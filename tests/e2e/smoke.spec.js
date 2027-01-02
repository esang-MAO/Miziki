#!/usr/bin/env node
// BD12 (docs/38_BEFORE_THE_DOMAIN.md): the one end-to-end check that no CI
// job ran before this -- import a real file, play it, reload, and prove
// the library survived. Everything else (lint, unit tests, both builds)
// already ran on every PR; nothing proved the built app actually imports
// and plays a track, or that a reload doesn't lose the library.
//
// Plain Node + @playwright/test's chromium launcher, not the
// @playwright/test runner -- same posture as tests/perf/nav.perf.js and
// tests/audio-render/run.js, so this adds no new test-framework config.
// Run by hand with `npm run test:e2e`; wired into .github/workflows/
// pr-checks.yml as its own required job, against the real built `dist/`
// (miziki.app's own root '/' base, served by the same static server
// tests/perf/lib/static-server.js already uses).
//
// No network: social config is empty in a fresh checkout, so this path
// never touches Supabase.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveDist } from '../perf/lib/static-server.js';
import { buildZip } from '../unit/zip-fixture.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

// Mirrors tests/perf/nav.perf.js's own findChromiumExecutable() -- the
// only Chromium build this environment actually installs is the full
// chrome-linux(64) one, not @playwright/test's default
// chrome-headless-shell expectation.
function findChromiumExecutable(){
  const browsersPath = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if(browsersPath && existsSync(browsersPath)){
    const dir = readdirSync(browsersPath).find(d => /^chromium-\d+$/.test(d));
    if(dir){
      const exe = path.join(browsersPath, dir, 'chrome-linux', 'chrome');
      if(existsSync(exe)) return exe;
      const exe64 = path.join(browsersPath, dir, 'chrome-linux64', 'chrome');
      if(existsSync(exe64)) return exe64;
    }
  }
  return undefined; // fall back to @playwright/test's own resolution
}

// A real, decodable PCM WAV file (mono tone), same shape as nav.perf.js's
// own buildWavFile() -- small and fast to synthesize but genuine audio for
// decodeAudioData() to actually decode, so the real addFiles() import path
// does real work, not a stub.
function buildWavFile(name, hz, durationSec = 3, sampleRate = 44100){
  const frames = Math.round(durationSec * sampleRate);
  const dataSize = frames * 4; // stereo, 16-bit = 4 bytes/frame
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + dataSize, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22); buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(dataSize, 40);
  for(let i = 0; i < frames; i++){
    const sample = Math.round(Math.sin(2 * Math.PI * hz * i / sampleRate) * 8000);
    const off = 44 + i * 4;
    buf.writeInt16LE(sample, off);
    buf.writeInt16LE(sample, off + 2);
  }
  return { name, mimeType: 'audio/wav', buffer: buf };
}

// "mm:ss" (src/util/text.js's fmt()) back to whole seconds, for comparing
// two #timeElapsed readings.
function parseElapsed(s){
  const m = /^(\d+):(\d\d)$/.exec((s || '').trim());
  if(!m) return null;
  return (+m[1]) * 60 + (+m[2]);
}

async function waitForSongRows(page, count){
  await page.click('#tabbar [data-route="library"]').catch(() => {});
  await page.click('[data-view="songs"]').catch(() => {});
  await page.waitForFunction(
    (n) => document.querySelectorAll('li[data-id]').length >= n,
    count,
    { timeout: 20000 },
  );
}

// Every control on Sundown's Sound side, clicked where a finger would land:
// page.click() refuses when something else is on top, which is what no unit
// test saw when one button's tap area covered all the others
// (docs/74_SUNDOWN.md, After).
async function checkSoundSide(page){
  const state = sel => page.locator(sel).evaluate(b => b.getAttribute('aria-pressed') || b.getAttribute('aria-checked') || b.getAttribute('aria-expanded'));
  const flips = async (sel, to) => {
    await page.click(sel, { timeout: 5000 });
    assert.equal(await state(sel), to, `${sel} should be ${to} after a tap`);
  };
  await page.click('#miniSunBtn');
  await page.click('[data-sundown-view="sound"]');
  await flips('[data-audition-pure]', 'true');
  await flips('[data-audition-pure]', 'false');
  await flips('[data-audition-pure]', 'true');
  for(const sel of ['[data-preset="worn"]', '[data-char-drift="full"]', '[data-surface-noise="off"]']) await flips(sel, 'true');
  assert.equal(await state('[data-audition-pure]'), 'false', 'another control ends the comparison');
  await flips('#surfaceNoiseUnderMusicBtn', 'true');
  await flips('#autoFlipToggle', 'false');
  await flips('#soundAdvancedToggle', 'true');
  await flips('#soundModeSwitch', 'false');
  await flips('#soundModeSwitch', 'true');
  await page.click('#sundownSheetClose');
}

// The Bins sheet from both of its ways in. Opened while the menu before it
// was still stepping back in history, it used to shut in the same moment.
async function checkBinsSheet(page){
  const open = () => page.locator('#binsOverlay').evaluate(o => o.classList.contains('open'));
  const sheetFrom = async (...taps) => {
    for(const sel of taps) await page.click(sel, { timeout: 5000 });
    await page.waitForTimeout(500);
    assert.equal(await open(), true, `the Bins sheet should stay open after ${taps.at(-1)}`);
  };
  const ordersInSort = async () => {
    await page.click('#crateGroupToggleTab');
    const names = await page.locator('#crateSortMenu .p-list-menu-item').allTextContents();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    return names;
  };
  await page.click('#tabbar [data-route="library"]');
  await page.click('[data-view="crate"]');
  assert.ok((await ordersInSort()).includes('Decade'));
  await sheetFrom('#crateGroupToggleTab', '.crate-sort-bins');
  await page.click('#binsBody [aria-label="Decade"]');
  await page.click('#binsHead .p-sheet-close');
  assert.ok(!(await ordersInSort()).includes('Decade'), 'an order switched off leaves the Sort list');
  await sheetFrom('#hdrOverflowBtn', '#crateBinsRow');
  await page.click('#binsHead .p-sheet-close');
}

async function main(){
  const distDir = path.join(ROOT, 'dist');
  if(!existsSync(distDir)){
    console.error('dist/ not found -- run `npm run build` first.');
    process.exit(1);
  }

  const { server, url } = await serveDist(distDir);
  const executablePath = findChromiumExecutable();
  // --no-sandbox/--disable-dev-shm-usage: the standard pair a GitHub
  // Actions runner needs for headless Chromium -- without them the
  // sandbox can silently fail to spin up a renderer process on some CI
  // hosts, which doesn't fail the page load itself but leaves anything
  // that depends on it (decodeAudioData, the analysis Worker addFiles()
  // uses) hanging rather than erroring. Harmless locally. --mute-audio/
  // --disable-features=AudioServiceOutOfProcess: added after CI started
  // hanging on exactly this ("Importing 2 of 2" never appears, every
  // single run, PRs #482/#483/#485/#486) with no page-side error ever
  // surfacing -- keeping the audio service in-process removes one more
  // place a renderer-spin-up failure under a CI sandbox can go silent.
  // (The same silent timeout on PRs #567-#572 turned out to be the
  // test's own wait racing the import -- see the #pathNote wait below.)
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', '--disable-features=AudioServiceOutOfProcess'],
  });

  try{
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    // Diagnostic only -- added after the hang above started, so a future
    // CI failure's log shows what the page itself saw (a thrown error, a
    // console.error from decodeAudioData, etc.) instead of just the bare
    // waitForFunction timeout, which says nothing about why.
    page.on('console', msg => console.log('[page]', msg.type(), msg.text()));
    page.on('pageerror', err => console.log('[pageerror]', err.message));
    // Same reasoning as nav.perf.js's own measureLongTaskDuringImportWhilePlaying():
    // a real iOS user with Reduce Motion skips the sleeve-opening ceremony's
    // requestAnimationFrame-driven steps outright (both the plain CSS media
    // query and util/motion.js's REDUCED flag, read once at module load, so
    // this has to be set before navigation).
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(url, { waitUntil: 'networkidle' });

    // "Importing N of M" is only on screen while addFiles()'s loop works on
    // that file -- the note is cleared the moment the batch ends. Two
    // 3-second WAVs import in well under a second on a fast runner, so
    // polling for the live text raced the import itself: whenever the
    // whole batch finished before the first poll, the text had already
    // come and gone and the wait sat out its full 90s for nothing (the
    // silent "Importing 2 of 2" timeout on PRs #567-#572, which passed and
    // failed on the same runner image). Record every note
    // the page shows instead, from before the files go in, then wait for
    // the batch to have reached file 2 and finished.
    await page.evaluate(() => {
      const el = document.querySelector('#pathNote');
      window.__pathNotes = [];
      new MutationObserver(records => {
        for(const r of records){
          for(const n of r.addedNodes) window.__pathNotes.push(n.textContent || '');
          if(r.type === 'characterData') window.__pathNotes.push(r.target.textContent || '');
        }
      }).observe(el, { childList: true, characterData: true, subtree: true });
    });

    const files = [buildWavFile('Smoke Track One.wav', 220), buildWavFile('Smoke Track Two.wav', 330)];
    await page.setInputFiles('#file', files, { timeout: 30000 });
    // Still generous -- a shared CI runner's CPU is slower than a dev
    // machine's for the real decode/store work addFiles() does per file.
    await page.waitForFunction(
      () => (window.__pathNotes || []).some(s => s.includes('Importing 2 of 2')) &&
        !(document.querySelector('#pathNote')?.textContent || '').startsWith('Importing'),
      null,
      { timeout: 90000 },
    );
    const note = ((await page.textContent('#pathNote')) || '').trim();
    assert.ok(!/^Imported \d+ of \d+/.test(note), `expected both files to import cleanly, got: ${note}`);

    await waitForSongRows(page, 2);
    let rows = await page.locator('li[data-id]').count();
    assert.equal(rows, 2, 'expected both imported tracks to show as rows');

    await page.locator('li[data-id]').first().click();
    await page.waitForFunction(
      () => document.getElementById('miniIndicator')?.classList.contains('playing'),
      null,
      { timeout: 20000 },
    );

    // docs/15_SURFACE_NOISE.md §1: Vinyl (the boot default) plays a
    // needle-drop lead-in before a fresh side's position actually starts
    // moving (src/audio/surface-noise.js's LEAD_IN_SEC) -- #timeElapsed
    // reads "0:00" until that clears, so wait for it to move off zero
    // before taking the "before" sample, not a fixed delay guessing at
    // the lead-in's own length.
    await page.waitForFunction(
      () => document.getElementById('timeElapsed')?.textContent !== '0:00',
      null,
      { timeout: 20000 },
    );
    const before = parseElapsed(await page.textContent('#timeElapsed'));
    assert.ok(before !== null, 'expected a readable elapsed time');
    // Poll rather than a single fixed sleep-then-compare -- #timeElapsed
    // only ticks to a new whole second every so often, and a "before"
    // sample taken right at a rollover can land within a second of
    // "after" even though playback is genuinely advancing underneath.
    await page.waitForFunction(
      (beforeSec) => {
        const m = /^(\d+):(\d\d)$/.exec((document.getElementById('timeElapsed')?.textContent || '').trim());
        if(!m) return false;
        return (+m[1]) * 60 + (+m[2]) > beforeSec;
      },
      before,
      { timeout: 15000 },
    );
    const after = parseElapsed(await page.textContent('#timeElapsed'));
    assert.ok(after > before, `expected playback position to advance (got ${before}s -> ${after}s)`);

    await page.reload({ waitUntil: 'networkidle' });

    await waitForSongRows(page, 2);
    rows = await page.locator('li[data-id]').count();
    assert.equal(rows, 2, 'expected both tracks to survive a reload');

    // AU1 (docs/16_AUDIO.md §2.1): a reload saves the queue/track/position
    // on pagehide and restores it paused -- "the mini player shows the
    // record... never autoplaying" -- the one DOM-visible proof that the
    // last-played track itself (not just the library) survived the reload.
    await page.waitForFunction(
      () => document.querySelector('.mini-player')?.classList.contains('resuming'),
      null,
      { timeout: 20000 },
    );
    const miniTitle = (await page.textContent('#miniTitle') || '').trim();
    assert.equal(miniTitle, 'Smoke Track One', 'expected the last-played track to be restored, paused, after reload');

    console.log('ok   import, play, reload: both tracks survive and the last-played track is restored');

    // BD14: the service worker registered during this session's launch
    // sequence should be active by now -- confirm it, then prove the app
    // still opens with no network at all (dist's own files served from its
    // cache) and the library (already in IndexedDB) still shows.
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.context().setOffline(true);
    await page.reload({ waitUntil: 'networkidle' });
    await waitForSongRows(page, 2);
    rows = await page.locator('li[data-id]').count();
    assert.equal(rows, 2, 'expected the library to load from the service worker cache while offline');
    await page.context().setOffline(false);
    console.log('ok   offline reload: service worker serves the app shell and the library still shows');

    // docs/75_ZIP_IMPORT.md: a record picked as one zip, read by the
    // browser's own unzipping. These songs carry no tags, so their names
    // come from the files and the zip.
    const inZip = ['01 Zip One', '02 Zip Two'].map((title, i) => {
      const wav = buildWavFile('Smoke Artist - Smoke Record - ' + title + '.wav', 440 + i * 110);
      return [wav.name, wav.buffer];
    });
    await page.setInputFiles('#file', { name: 'Smoke Artist - Smoke Record.zip', mimeType: 'application/zip',
      buffer: buildZip(inZip, { squash: true }) }, { timeout: 30000 });
    await waitForSongRows(page, 4);
    await page.waitForFunction(
      () => /^Smoke Record\s*Added/.test(document.getElementById('pathToastText')?.textContent || ''),
      null,
      { timeout: 20000 },
    );
    assert.equal(await page.locator('li[data-id]').count(), 4, 'expected both songs in the zip to be added');
    assert.ok((await page.textContent('body')).includes('Zip Two'), 'expected a song name taken from its file name');
    console.log('ok   zip: both songs of a record are added from one zip');

    // last, since it changes settings; a song first, so there is a sound to change
    await page.locator('li[data-id]').first().click();
    await page.waitForFunction(
      () => document.getElementById('miniIndicator')?.classList.contains('playing'),
      null,
      { timeout: 20000 },
    );
    await checkSoundSide(page);
    console.log('ok   sundown: every control on the Sound side takes a tap');

    await checkBinsSheet(page);
    console.log('ok   bins: the sheet stays open from both ways in, and a switch takes effect');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error('FAIL', err && err.message ? err.message : err);
  process.exitCode = 1;
});
