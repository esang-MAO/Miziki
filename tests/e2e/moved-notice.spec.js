#!/usr/bin/env node
// docs/40_THE_DOMAIN.md DM3's own test: the old GitHub Pages address needs
// to actually hand off from the real app's installed service worker to the
// moved/ folder's retiring one. Proves that end to end -- build the old app
// (MIZIKI_BASE=/Miziki/), serve it, let its service worker install and
// cache real files, then swap the same server over to moved/ and confirm
// the retiring worker (moved/sw.js) clears every cache, unregisters, and
// the notice shows.
//
// Plain Node + @playwright/test's launchers, not the test runner -- same
// posture as tests/e2e/smoke.spec.js/tests/audio-render/run.js. Not CI --
// run by hand with `npm run test:moved-notice` after touching moved/.
// Chromium always; WebKit too if installed (skip, not fail, if not).
import { chromium, webkit } from '@playwright/test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import http from 'node:http';
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const DIST_DIR = path.join(ROOT, 'dist');
const MOVED_DIR = path.join(ROOT, 'moved');
const BASE_PATH = '/Miziki/';

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon',
};

// A static server whose served directory can be swapped mid-run, without
// restarting (and so without changing the origin a service worker's scope
// and cache are keyed to) -- that swap is this test's whole point: it's
// what makes a later navigation fetch moved/sw.js as a byte-different
// replacement for the old app's dist/sw.js at the same URL.
function serveSwappable(initialDir, basePath){
  let dir = initialDir;
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if(!urlPath.startsWith(basePath)){
      res.writeHead(404); res.end('not under ' + basePath); return;
    }
    let rel = urlPath.slice(basePath.length);
    if(rel === '') rel = 'miziki.html';
    const filePath = path.join(dir, rel);
    if(!existsSync(filePath) || !statSync(filePath).isFile()){
      res.writeHead(404); res.end('not found: ' + rel); return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    createReadStream(filePath).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        server,
        setDir: (d) => { dir = d; },
        urlFor: (rel) => `http://127.0.0.1:${port}${basePath}${rel}`,
      });
    });
  });
}

// Mirrors tests/perf/nav.perf.js's/tests/e2e/smoke.spec.js's own
// findChromiumExecutable() -- this environment only installs the full
// chrome-linux(64) build, not @playwright/test's default
// chrome-headless-shell expectation.
function findExecutable(engine){
  const browsersPath = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if(!browsersPath || !existsSync(browsersPath)) return undefined;
  const prefix = engine === 'chromium' ? /^chromium-\d+$/ : /^webkit-\d+$/;
  const dir = readdirSync(browsersPath).find(d => prefix.test(d));
  if(!dir) return undefined;
  if(engine === 'chromium'){
    for(const sub of ['chrome-linux64', 'chrome-linux']){
      const exe = path.join(browsersPath, dir, sub, 'chrome');
      if(existsSync(exe)) return exe;
    }
    return undefined;
  }
  const exe = path.join(browsersPath, dir, 'pw_run.sh');
  return existsSync(exe) ? exe : undefined;
}

async function launchEngine(engine){
  const launcher = engine === 'chromium' ? chromium : webkit;
  const executablePath = findExecutable(engine);
  try{
    const browser = await launcher.launch(executablePath ? { executablePath } : {});
    return { browser, skipped: false };
  }catch(err){
    return { browser: null, skipped: true, reason: err.message.split('\n')[0] };
  }
}

async function runInEngine(engine){
  const { browser, skipped, reason } = await launchEngine(engine);
  if(skipped){
    console.log(`  [${engine}] skipped: ${reason}`);
    return;
  }
  const { server, setDir, urlFor } = await serveSwappable(DIST_DIR, BASE_PATH);
  try{
    const page = await browser.newPage();

    // Phase 1: the old app, service worker installed and caching.
    await page.goto(urlFor('miziki.html'));
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    const cachedBefore = await page.evaluate(async () => (await caches.keys()).length);
    assert.ok(cachedBefore > 0, `[${engine}] old app's service worker should have cached files`);

    // Phase 2: swap the server to moved/ and reload -- the browser fetches
    // miziki.html fresh (a navigation always revalidates), gets the notice
    // page back, and its own script registers moved/sw.js at the same
    // scope the old worker held.
    setDir(MOVED_DIR);
    await page.goto(urlFor('miziki.html'));
    await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.register('sw.js');
      await reg.update();
    });

    // The retiring worker calls skipWaiting() on install, so activate (and
    // its cache-clear/unregister/client-navigate) runs without waiting for
    // every old client to close -- which means the very evaluate() below
    // can itself get caught mid-navigation and have its execution context
    // torn down. That's expected here, not a bug: treat it as "not done
    // yet" and keep polling, the same as an evaluate that just returns
    // false.
    const deadline = Date.now() + 10000;
    let cleared = false;
    while(Date.now() < deadline){
      try{
        cleared = await page.evaluate(async () => {
          const keys = await caches.keys();
          const regs = await navigator.serviceWorker.getRegistrations();
          return keys.length === 0 && regs.length === 0;
        });
      }catch(err){
        if(!/Execution context was destroyed/.test(err.message)) throw err;
        cleared = false;
      }
      if(cleared) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    assert.ok(cleared, `[${engine}] caches and the service worker registration should both be gone`);

    // The retiring worker's own client.navigate() may still be settling;
    // wait for that reload to finish before reading the notice's text.
    await page.waitForLoadState('load');
    const text = await page.evaluate(() => document.body.textContent);
    assert.ok(/moved/i.test(text), `[${engine}] the notice should show`);

    console.log(`  [${engine}] caches cleared, registration gone, notice shows`);
  }finally{
    server.close();
    await browser.close();
  }
}

async function main(){
  console.log(`Building the old app (MIZIKI_BASE=${BASE_PATH})...`);
  execSync('npm run build', {
    cwd: ROOT, stdio: 'inherit',
    env: { ...process.env, MIZIKI_BASE: BASE_PATH },
  });

  for(const engine of ['chromium', 'webkit']){
    console.log(`Running in ${engine}...`);
    await runInEngine(engine);
  }
  console.log('moved-notice: all engines passed (or skipped where not installed).');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
