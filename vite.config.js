// package.json has no "type": "module" (tests/client.test.js uses require()
// and must keep working unchanged), so this file is loaded as CommonJS —
// plain require()/module.exports, not import/export.
const { defineConfig } = require('vite');
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');

// BD13 (docs/38_BEFORE_THE_DOMAIN.md): the "Copy error log" sheet shows an
// app build id so Ken can match a tester's report to a commit -- a short
// git SHA, read once at config load (same build serves every request in
// `vite dev` too, so this doesn't need to run per-request). Falls back to
// 'dev' wherever git isn't available (a tarball checkout, a shallow clone
// with no HEAD) rather than failing the build over a diagnostic label.
function buildId(){
  try{
    return execSync('git rev-parse --short HEAD', { cwd: __dirname }).toString().trim();
  }catch(_e){
    return 'dev';
  }
}

// src/theme-boot.js (D2, docs/DESKTOP_LAYOUT.md) — the anti-flash head
// script: a plain classic <script src>, not type="module", so Vite leaves
// it completely untouched rather than bundling it. It has to run before
// src/ui/theme.js (a real module, bundled normally) even loads, which is
// the whole point of it being a separate file in the first place.
// (src/miziki-social.js used to need the same treatment via a sibling
// copySocialClient() plugin here, but TR3, docs/19_PLAYER.md turned it
// into a real ES module, statically imported for its side effect from
// src/main.js, so Vite now bundles and minifies it normally like any
// other module — no plugin needed.)
function copyThemeBoot() {
  return {
    name: 'copy-theme-boot',
    apply: 'build',
    closeBundle() {
      const from = path.resolve(__dirname, 'src/theme-boot.js');
      const toDir = path.resolve(__dirname, 'dist/src');
      fs.mkdirSync(toDir, { recursive: true });
      fs.copyFileSync(from, path.join(toDir, 'theme-boot.js'));
    },
  };
}

// The base this build is deployed under — miziki.app's root '/' unless
// MIZIKI_BASE overrides it. Nothing deploys under another base any more
// (docs/40_THE_DOMAIN.md's DM3 retired the old GitHub Pages address to a
// plain, hand-written moved/ folder that Vite never builds); the override
// survives only for tests/e2e/moved-notice.spec.js, which still needs to
// build the old app under its old '/Miziki/' base to prove the hand-off
// works. Read once here so both the `base` config below and
// serviceWorkerPlugin's own precache-path building agree with each other.
const BASE = process.env.MIZIKI_BASE || '/';

// BD14 (docs/38_BEFORE_THE_DOMAIN.md): at closeBundle, once every other
// file is already in dist/ (registered after copyThemeBoot above, so its
// copy is included too), list every file and write dist/sw.js from
// src/sw-template.js with the real precache list and build id substituted
// in — see that file's own header comment for the placeholder format.
// Runs for a Cloudflare preview build too (serviceWorker.register() itself,
// src/main.js, only ever reaches the real `navigator.serviceWorker` where
// it exists, so this doesn't add any risk there).
function serviceWorkerPlugin() {
  return {
    name: 'service-worker',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      const paths = [];
      // _redirects and _headers at dist/'s root are host control files
      // (Cloudflare Pages/Workers reads them to configure routing/headers)
      // rather than app files: Cloudflare consumes them and never serves
      // them over HTTP, so a cache.addAll() entry for either would always
      // fail and keep the service worker's install from ever completing
      // (docs/40_THE_DOMAIN.md finding 4).
      const SKIP_AT_ROOT = new Set(['_redirects', '_headers']);
      (function walk(dir, isRoot) {
        for (const name of fs.readdirSync(dir)) {
          if (isRoot && SKIP_AT_ROOT.has(name)) continue;
          const full = path.join(dir, name);
          if (fs.statSync(full).isDirectory()) walk(full, false);
          else paths.push(BASE + path.relative(distDir, full).split(path.sep).join('/'));
        }
      })(distDir, true);

      let sw = fs.readFileSync(path.resolve(__dirname, 'src/sw-template.js'), 'utf8');
      sw = sw.replace('"__MIZIKI_PRECACHE_LIST__"', JSON.stringify(paths));
      sw = sw.replace('"__MIZIKI_BUILD_ID__"', JSON.stringify(buildId()));
      fs.writeFileSync(path.join(distDir, 'sw.js'), sw);
    },
  };
}

// miziki.html carries about 45 KB of developer notes, over a third of the
// page. They stay in the source and are left out of the built page. Runs
// after Vite's own work on the page, so nothing it adds is lost.
function withoutComments(html) {
  let out = '', at = 0;
  for (;;) {
    const start = html.indexOf('<!--', at);
    if (start < 0) return out + html.slice(at);
    const end = html.indexOf('-->', start + 4);
    if (end < 0) throw new Error('miziki.html has a comment that never closes');
    out += html.slice(at, start);
    at = end + 3;
    if (html[at] === '\n') at++;
  }
}
function stripHtmlComments() {
  return {
    name: 'strip-html-comments',
    apply: 'build',
    transformIndexHtml: { order: 'post', handler: withoutComments },
  };
}

module.exports = defineConfig({
  // The deployed app is saved to the home screen at this exact path
  // (https://miziki.app/miziki.html) — base stays '/' so every asset URL
  // the build emits resolves correctly at the domain root.
  base: BASE,
  build: {
    outDir: 'dist',
    rollupOptions: {
      // miziki.html, not index.html, is the one entry point — its name
      // must be preserved in dist/ since that's the saved home-screen URL.
      input: path.resolve(__dirname, 'miziki.html'),
    },
  },
  // serviceWorkerPlugin must run after copyThemeBoot -- it walks dist/ to
  // build the precache list, so everything else needs to already be there.
  plugins: [stripHtmlComments(), copyThemeBoot(), serviceWorkerPlugin()],
  // src/util/debug-log.js reads this through a `typeof __BUILD_ID__ !==
  // 'undefined'` guard, so plain Node (tests/unit, not bundled by Vite)
  // just falls back to 'dev' instead of needing this define too.
  define: { __BUILD_ID__: JSON.stringify(buildId()) },
});
