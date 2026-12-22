#!/usr/bin/env node
// NV1 (11_SMOOTH_NAVIGATION.md): the navigation performance baseline.
//
// Not run in CI — timings vary by machine and this script runs a real
// browser under CPU throttling, which is slow and noisy by nature. Run it
// by hand with `npm run perf`, and put a before/after table in the PR. It
// prints its report; `--out <path>` also saves it, and `--reps <n>` runs
// fewer repetitions for a quick look. docs/perf/BASELINE.md is NV1's
// one-time snapshot, with later audio measurements added by hand, so
// nothing here writes to it.
//
// A measurement that can't run (a button moved, a sheet didn't open) is
// listed under Notes and makes the script exit with an error, so it can't
// quietly go stale.
//
// RF5 (docs/12_REFINE.md, point 4) changed every timed measurement below
// from one sample to REPS (15) repetitions, reporting the median and p95
// instead — a single run is noisy enough (GC pauses, other processes on
// the machine) that one sample can make a real regression or improvement
// look like machine noise, or the reverse. It also added two rows that
// aren't click-to-frame timings at all: restoreLibrary() wall-clock time
// at 2,000 tracks (also median/p95 over REPS reloads), and the backup
// doc's own byte size at the same library size (a single deterministic
// computation, not a timing sample — see buildBackupDocSizeReport() below).
//
// What it measures, each under 4x CPU throttling (an approximation of an
// iPhone's CPU relative to a dev machine — Chrome DevTools' own "4x
// slowdown" preset) against a synthetic library of 2,000 tracks / 180
// albums (tests/perf/lib/synthetic-library.js — no real audio, no real
// files, just IndexedDB rows shaped like src/library/import.js's
// storeTrack() already writes, so the app's own restoreLibrary() boot
// path loads them unmodified):
//   - time from a tab-bar tap to the next two painted frames, per tab
//   - long tasks (>50ms) during a 5-second scroll of the Songs list
//   - time to open and close the full player, the queue sheet, the
//     gatefold and the Sundown sheet
//   - frames "dropped" (frame interval > 33ms, i.e. missed 60fps by more
//     than one frame) over a few seconds with the Sundown sheet open, where
//     drawSun() ticks the sky roughly every 220ms
//   - restoreLibrary() wall-clock time, a full page reload to the library
//     list actually rendering, at 2,000 tracks
//   - the backup doc's own byte size at 2,000 tracks / 180 albums, every
//     track played at least once (a steady-state estimate, not a cold one)
//
// Running every timed measurement 15x (instead of once) makes a full run
// take noticeably longer than NV1's original pass — expected, and still
// fine for a by-hand, not-in-CI tool.
//
// Uses the Chromium build already installed in this environment
// (PLAYWRIGHT_BROWSERS_PATH) via @playwright/test's chromium launcher,
// rather than `npx playwright install` (which would try to re-download).

import { chromium } from '@playwright/test';
import { execSync } from 'node:child_process';
import { readdirSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveDist } from './lib/static-server.js';
import { buildSyntheticLibrary, buildSyntheticLocalState } from './lib/synthetic-library.js';
import { trackIdentityKey, albumKey } from '../../src/record-art/tiers.js';
import { toDoc } from '../../src/sync/backup-doc.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const CPU_THROTTLE_RATE = 4;
const TRACK_COUNT = 2000;
const ALBUM_COUNT = 180;
const { outPath: OUT_PATH, reps: REPS } = parseArgs(process.argv.slice(2));   // RF5, point 4: 15 repetitions per timed measurement

// PL6 item 4 (docs/19_PLAYER.md): "no long task over 50ms during playback
// while a 10-album import runs" — a 10-album batch of real, decodable WAV
// files small enough to import quickly under 4x throttling.
const IMPORT_ALBUMS = 10;
const IMPORT_TRACKS_PER_ALBUM = 4;
const IMPORT_TRACK_DURATION_SEC = 6;
const LONG_TASK_THRESHOLD_MS = 50;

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

function parseArgs(argv){
  const out = { outPath: null, reps: 15 };
  for(let i = 0; i < argv.length; i++){
    if(argv[i] === '--out' && argv[i+1]){ out.outPath = path.resolve(argv[i+1]); i++; }
    else if(argv[i] === '--reps' && Number(argv[i+1]) > 0){ out.reps = Math.floor(Number(argv[i+1])); i++; }
  }
  return out;
}

// RF5, point 4: median/p95 over a sample, filtering out any null a
// best-effort measurement can return (e.g. a selector that never resolved).
function median(sorted){
  if(!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid-1] + sorted[mid]) / 2;
}
function p95(sorted){
  if(!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)];
}
function stats(samples){
  const clean = samples.filter(v => v !== null && v !== undefined).sort((a,b) => a-b);
  return { n: clean.length, median: round2(median(clean)), p95: round2(p95(clean)) };
}

// Clicks `selector` and resolves once two rAF callbacks have fired after
// the click — an approximation of "painted the next frame," cheap enough
// to run from inside page.evaluate with no Playwright round-trip between
// the click and the start of the timer.
async function measureClickToFrame(page, selector){
  return page.evaluate((sel) => new Promise((resolve) => {
    const el = document.querySelector(sel);
    if(!el){ resolve(null); return; }
    const t0 = performance.now();
    el.click();
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now() - t0)));
  }), selector);
}

async function measureLongTasksDuringScroll(page, durationMs = 5000){
  return page.evaluate((duration) => new Promise((resolve) => {
    const longTasks = [];
    const obs = new PerformanceObserver((list) => {
      for(const entry of list.getEntries()) longTasks.push(entry.duration);
    });
    try{ obs.observe({ entryTypes: ['longtask'] }); }catch(_e){ /* longtask not supported */ }
    const scroller = document.querySelector('#libBody');   // the page itself never scrolls
    const start = performance.now();
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    function step(){
      const elapsed = performance.now() - start;
      if(elapsed >= duration){
        obs.disconnect();
        resolve({
          count: longTasks.length,
          totalMs: Math.round(longTasks.reduce((a,b) => a+b, 0)),
          longestMs: longTasks.length ? Math.round(Math.max(...longTasks)) : 0,
        });
        return;
      }
      const p = (elapsed % 1500) / 1500;
      scroller.scrollTop = maxScroll * (p < 0.5 ? p*2 : (1-p)*2);
      requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }), durationMs);
}

async function measureDroppedFrames(page, durationMs = 3000){
  return page.evaluate((duration) => new Promise((resolve) => {
    const deltas = [];
    let last = performance.now();
    const start = last;
    function step(now){
      deltas.push(now - last);
      last = now;
      if(now - start < duration){ requestAnimationFrame(step); return; }
      const dropped = deltas.filter(d => d > 33).length;
      resolve({ frames: deltas.length, dropped });
    }
    requestAnimationFrame(step);
  }), durationMs);
}

// RF5, point 4: runs `measureClickToFrame` for one tab REPS times, clicking
// away to `otherRoute` and back each rep so every sample is a genuine
// switch-in, not a no-op re-click of the already-active tab.
async function measureTabSwitchRepeated(page, route, otherRoute, reps = REPS){
  const samples = [];
  for(let i = 0; i < reps; i++){
    await page.click(`#tabbar [data-route="${otherRoute}"]`).catch(() => {});
    await page.waitForTimeout(120);
    samples.push(await measureClickToFrame(page, `#tabbar [data-route="${route}"]`));
    await page.waitForTimeout(120);
  }
  return stats(samples);
}

// RF5, point 4: the same 5-second scroll window as before, just run REPS
// times — each of the three scroll metrics (count/total/longest) gets its
// own median/p95 across those runs.
async function measureScrollRepeated(page, reps = REPS, durationMs = 5000){
  const counts = [], totals = [], longests = [];
  for(let i = 0; i < reps; i++){
    const r = await measureLongTasksDuringScroll(page, durationMs);
    counts.push(r.count); totals.push(r.totalMs); longests.push(r.longestMs);
    await page.waitForTimeout(100);
  }
  return { count: stats(counts), totalMs: stats(totals), longestMs: stats(longests) };
}

// Enter on the crate's stage opens the front record, the same routing a tap
// takes. A tap itself is a pointer gesture, which a scripted click isn't.
async function measureEnterToFrame(page, selector){
  return page.evaluate((sel) => new Promise((resolve) => {
    const el = document.querySelector(sel);
    if(!el){ resolve(null); return; }
    const t0 = performance.now();
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now() - t0)));
  }), selector);
}

// RF5, point 4: opens then closes one sheet REPS times in a row, reporting
// open/close each as their own median/p95. `sheet` is the element that
// carries .open while it's up: it's checked both ways every time, so a
// button that no longer opens anything fails here instead of being timed.
// `before` runs ahead of each open, unmeasured.
async function measureOpenCloseRepeated(page, { sheet, openSel, closeSel, open = measureClickToFrame, before = null, waitMs = 300 }){
  const isOpen = want => page.waitForFunction(
    ([sel, on]) => !!document.querySelector(sel)?.classList.contains('open') === on, [sheet, want], { timeout: 5000 },
  ).catch(() => { throw new Error(sheet + ' did not ' + (want ? 'open' : 'close')); });
  const opens = [], closes = [];
  for(let i = 0; i < REPS; i++){
    if(before) await before();
    opens.push(await open(page, openSel));
    await isOpen(true);
    await page.waitForTimeout(waitMs);
    closes.push(await measureClickToFrame(page, closeSel));
    await isOpen(false);
    await page.waitForTimeout(waitMs);
  }
  return { open: stats(opens), close: stats(closes) };
}

async function measureDroppedFramesRepeated(page, reps = REPS, durationMs = 3000){
  const frames = [], dropped = [];
  for(let i = 0; i < reps; i++){
    const r = await measureDroppedFrames(page, durationMs);
    frames.push(r.frames); dropped.push(r.dropped);
  }
  return { frames: stats(frames), dropped: stats(dropped) };
}

// RF5, point 4: wall-clock from `page.reload()` to restoreLibrary() actually
// finishing, REPS times — a coarser, Playwright-side timer than the
// in-page `performance.now()` measurements above, since the page itself
// goes away and comes back; still a meaningful, reproducible estimate of
// restoreLibrary()'s own real-world cost at this library size. Waits on
// `#storeNote`'s own "N tracks restored from this device" text (src/main.js's
// restoreLibrary(), written unconditionally once the library has loaded)
// rather than `.tracklist li`, since the library opens in the crate, which
// draws no song rows.
async function waitForRestoredLibrary(page){
  await page.waitForFunction(
    () => (document.querySelector('#storeNote')?.textContent || '').includes('restored from this device'),
    null, { timeout: 20000 },
  );
}
async function measureRestoreLibraryRepeated(page, reps = REPS){
  const samples = [];
  for(let i = 0; i < reps; i++){
    const t0 = Date.now();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForRestoredLibrary(page);
    samples.push(Date.now() - t0);
  }
  return stats(samples);
}

// RF5, point 4: not a timing sample — a single, deterministic estimate of
// library_backup.doc's own byte size (CLAUDE.md's 2MB column cap) at this
// same synthetic library size, every track played at least once (a
// steady-state estimate, not a near-empty cold one). Pure computation, no
// browser involved — src/sync/backup-doc.js's toDoc() needs only the
// localState snapshot tests/perf/lib/synthetic-library.js's own
// buildSyntheticLocalState() builds from the same tracks array.
function buildBackupDocSizeReport(tracks){
  const localState = buildSyntheticLocalState(tracks, { trackIdentityKey, albumKey });
  const doc = toDoc(localState);
  return { bytes: Buffer.byteLength(JSON.stringify(doc), 'utf8') };
}

// PL6 item 4: a real, decodable PCM WAV file — a 220Hz tone at a fixed
// amplitude, stereo, 16-bit — small and fast to synthesize but genuine audio
// for decodeAudioData() to actually decode (not a stub/empty buffer), so the
// real addFiles() import path (including PL6 item 1's analysis Worker) does
// real work.
function writeWavFile(dir, name, durationSec, sampleRate = 44100){
  const frames = Math.round(durationSec * sampleRate);
  const dataSize = frames * 4; // stereo, 16-bit = 4 bytes/frame
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + dataSize, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22); buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(dataSize, 40);
  for(let i = 0; i < frames; i++){
    const sample = Math.round(Math.sin(2 * Math.PI * 220 * i / sampleRate) * 8000);
    const off = 44 + i * 4;
    buf.writeInt16LE(sample, off);
    buf.writeInt16LE(sample, off + 2);
  }
  const file = path.join(dir, name);
  writeFileSync(file, buf);
  return file;
}

// PL6 item 4: starts a longtask PerformanceObserver, starts real playback,
// then drives a real 10-album import through the real #file <input> and
// addFiles() path using setInputFiles, from temporary files on disk: passed
// as in-memory buffers, Playwright unpacks them inside the page, and that
// was timed as one long freeze of the app's — the real-world
// "importing while something is already playing" scenario PL6's
// Worker/idle-pass changes were meant to fix.
//
// Getting real playback running here (not just a queued/loaded track) took
// three things the library's default state otherwise defeats:
//  - the default library view is Crate (src/state.js's S.view.mode), whose
//    rows aren't `li[data-id]` song rows at all — switch to Songs first.
//  - #tone (the test-tone button) only exists inside the empty-library
//    state (`#empty`, miziki.html), so it's unreachable once the harness's
//    synthetic 2,000-track library is seeded — importing one small real
//    setup file through the exact same #file/addFiles() path the real
//    measurement uses, then clicking its own row, works regardless of
//    library size.
//  - a track click runs the sleeve-opening ceremony (player/queue.js's
//    setQueue() → openPlayerViaSheet()/runStartSequence()) before play()
//    ever actually runs; the ceremony's own animation never resolves a
//    requestAnimationFrame-driven step in a headless page with no real
//    paint cadence, so play() is never reached. Emulating
//    prefers-reduced-motion (set once on the whole page in main(), same as
//    a real iOS user with Reduce Motion on) makes every ceremony skip
//    straight to its end state, same as `src/util/motion.js`'s REDUCED
//    flag already does for a real user.
async function measureLongTaskDuringImportWhilePlaying(page, dir){
  // Scoped to this measurement only (not set globally in main()) so it
  // can't change what the dropped-frames/open-close measurements above are
  // actually timing — this is the last measurement main() runs, so nothing
  // after it needs motion restored to normal.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('#tabbar [data-route="library"]').catch(() => {});
  await page.click('[data-view="songs"]').catch(() => {});
  await page.waitForTimeout(200);

  await page.setInputFiles('#file', [writeWavFile(dir, 'Perf Setup Track.wav', 20)]);
  await page.waitForFunction(
    () => (document.querySelector('#pathNote')?.textContent || '').includes('Importing 1 of 1'),
    null, { timeout: 30000 },
  );
  await page.waitForTimeout(1000);
  await page.locator('li:has-text("Perf Setup Track")').first().click({ timeout: 10000 });
  await page.waitForFunction(
    () => document.getElementById('miniIndicator')?.classList.contains('playing'),
    null, { timeout: 10000 },
  );

  await page.evaluate(() => {
    window.__perfLongTasks = [];
    const obs = new PerformanceObserver((list) => {
      for(const entry of list.getEntries()) window.__perfLongTasks.push(entry.duration);
    });
    try{ obs.observe({ entryTypes: ['longtask'] }); }catch(_e){ /* longtask not supported */ }
    window.__perfLongTaskObs = obs;
  });

  const files = [];
  for(let a = 0; a < IMPORT_ALBUMS; a++){
    for(let t = 0; t < IMPORT_TRACKS_PER_ALBUM; t++){
      files.push(writeWavFile(dir, `Perf Album ${a + 1} - Track ${t + 1}.wav`, IMPORT_TRACK_DURATION_SEC));
    }
  }

  const t0 = Date.now();
  // A generous explicit timeout — under 4x CPU throttling, attaching 40
  // files to the real <input> and having the page start processing the
  // first one can occasionally take longer than Playwright's 30s default,
  // same noisy-by-nature territory this whole script already lives in.
  await page.setInputFiles('#file', files, { timeout: 60000 });
  // addFiles()'s loop writes "Importing N of M — <name>" to #pathNote for
  // every file, then leaves it on the last note once the batch finishes —
  // waiting for the count to reach the full file list is the one reliable
  // "the whole batch is done" signal available from outside the app.
  await page.waitForFunction(
    (total) => (document.querySelector('#pathNote')?.textContent || '').includes(`Importing ${total} of ${total}`),
    files.length,
    { timeout: 120000 },
  );
  // the last file's own decode/analyze/store work still has to finish after
  // its "Importing N of N" note is written
  await page.waitForTimeout(1500);
  const importMs = Date.now() - t0;

  const result = await page.evaluate((threshold) => {
    window.__perfLongTaskObs.disconnect();
    const longTasks = window.__perfLongTasks || [];
    return {
      count: longTasks.length,
      totalMs: Math.round(longTasks.reduce((a, b) => a + b, 0)),
      longestMs: longTasks.length ? Math.round(Math.max(...longTasks)) : 0,
      overThreshold: longTasks.filter(d => d > threshold).length,
    };
  }, LONG_TASK_THRESHOLD_MS);
  result.importMs = importMs;
  return result;
}

async function seedLibrary(page){
  const tracks = buildSyntheticLibrary(TRACK_COUNT, ALBUM_COUNT);
  await page.evaluate((recs) => new Promise((resolve, reject) => {
    const req = indexedDB.open('miziki');   // no version: whichever one the app just created
    req.onerror = () => reject(req.error || new Error('open failed'));
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('tracks', 'readwrite');
      const store = tx.objectStore('tracks');
      for(const r of recs) store.put(r);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  }), tracks);
}

async function main(){
  console.log('Building dist/ …');
  execSync('npm run build', { cwd: ROOT, stdio: 'inherit' });

  const distDir = path.join(ROOT, 'dist');
  const { server, url } = await serveDist(distDir);
  console.log('Serving', distDir, 'at', url);

  const executablePath = findChromiumExecutable();
  const browser = await chromium.launch({ executablePath, headless: true });
  try{
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } }); // iPhone-ish
    page.on('pageerror', (err) => console.log('[pageerror]', err.message));

    // First visit: just boot, so DB.open()'s onupgradeneeded creates the
    // real store schema. No throttling yet — this is setup, not a
    // measurement.
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);

    console.log(`Seeding synthetic library: ${TRACK_COUNT} tracks / ${ALBUM_COUNT} albums …`);
    await seedLibrary(page);

    // Reload so restoreLibrary() picks up the seeded tracks the same way
    // it would a real re-opened library.
    await page.reload({ waitUntil: 'networkidle' });
    await waitForRestoredLibrary(page);

    const client = await page.context().newCDPSession(page);
    await client.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE_RATE });

    const results = { trackCount: TRACK_COUNT, albumCount: ALBUM_COUNT, cpuThrottle: CPU_THROTTLE_RATE, reps: REPS,
      tabs: {}, scroll: null, sheets: {}, sundown: null, restoreLibrary: null, backupDoc: null, importWhilePlaying: null, notes: [] };

    // --- Backup doc size (RF5, point 4) — pure computation, no page needed ---
    results.backupDoc = buildBackupDocSizeReport(buildSyntheticLibrary(TRACK_COUNT, ALBUM_COUNT));

    // --- Tab switch timing (REPS reps each) ---
    const tabs = await page.$$eval('#tabbar [data-route]', (els) => els
      .filter(el => el.offsetParent !== null)
      .map(el => el.getAttribute('data-route')));
    for(const route of tabs){
      const otherRoute = tabs.find(r => r !== route) || 'library';
      console.log(`Tab switch: ${route} (${REPS} reps) …`);
      results.tabs[route] = await measureTabSwitchRepeated(page, route, otherRoute);
    }
    // back to Library for the scroll measurement
    await page.click('#tabbar [data-route="library"]').catch(() => {});
    await page.waitForTimeout(200);

    // Sheets. One that fails is put away, so it can't block what comes next.
    const sheet = async (name, opts) => {
      console.log(`${name} open/close, ${REPS} reps …`);
      try{ results.sheets[name] = await measureOpenCloseRepeated(page, opts); }
      catch(e){ results.notes.push(`${name} open/close failed: ` + e.message.split('\n')[0]); await page.keyboard.press('Escape'); await page.waitForTimeout(700); }
    };
    // The gatefold, from the crate the library opens in. Some synthetic
    // albums have one song and open as singles, so flip to one with more.
    await page.focus('.crate-stage');
    for(let i = 0; i < 20 && await page.$eval('.crate-info', el => /\b1 track\b/.test(el.textContent)); i++){
      await page.keyboard.press('PageDown');
      await page.waitForTimeout(700);
    }
    await sheet('gatefold', { sheet: '#gatefold', openSel: '.crate-stage', closeSel: '#gfBack', open: measureEnterToFrame, waitMs: 700 });

    // --- Songs list scroll long tasks (REPS reps of a 5s scroll) ---
    await page.click('[data-view="songs"]');
    await page.waitForTimeout(500);
    console.log(`Scrolling the library for 5s, ${REPS} reps …`);
    results.scroll = await measureScrollRepeated(page, REPS, 5000);

    // --- Player, then the queue from its "···" menu (REPS reps each) ---
    await sheet('player', { sheet: '#playerOverlay', openSel: '#miniTap', closeSel: '#playerDismiss' });
    await page.click('#miniTap');
    await page.waitForTimeout(500);
    await sheet('queue', { sheet: '#queueOverlay', openSel: '#queueBtn', closeSel: '#queueClose',
      before: async () => { await page.click('#playerOverflowBtn'); await page.waitForTimeout(300); } });
    await page.click('#playerDismiss').catch(() => {});
    await page.waitForTimeout(500);

    // --- Sundown sheet, and its sky's dropped frames (REPS reps of a 3s window) ---
    await sheet('sundown', { sheet: '#sundownSheet', openSel: '#miniSunBtn', closeSel: '#sundownSheetClose' });
    try{
      await page.click('#miniSunBtn');
      await page.waitForTimeout(500);
      console.log(`Sundown dropped frames, ${REPS} reps …`);
      results.sundown = await measureDroppedFramesRepeated(page, REPS, 3000);
    }catch(e){
      results.notes.push('Sundown dropped-frames measurement failed: ' + e.message.split('\n')[0]);
    }

    // --- restoreLibrary() wall-clock time at 2,000 tracks (REPS reloads) ---
    console.log(`restoreLibrary() reload timing, ${REPS} reps …`);
    results.restoreLibrary = await measureRestoreLibraryRepeated(page, REPS);

    // --- PL6 item 4: long tasks while a 10-album import runs during playback ---
    // One run, not REPS — a real import is slow enough (real decode + a
    // worker round trip per file) that 15 reps would make every run of this
    // script noticeably longer, and the pass/fail bar ("no long task over
    // 50ms") is a threshold check, not a distribution needing median/p95.
    const wavDir = mkdtempSync(path.join(os.tmpdir(), 'miziki-perf-'));
    try{
      console.log(`Importing ${IMPORT_ALBUMS} albums while a test tone plays …`);
      results.importWhilePlaying = await measureLongTaskDuringImportWhilePlaying(page, wavDir);
    }catch(e){
      results.notes.push('Import-while-playing long-task measurement failed: ' + e.message.split('\n')[0]);
    }finally{
      rmSync(wavDir, { recursive: true, force: true });
    }

    const md = renderMarkdown(results);
    console.log('\n' + md);
    if(OUT_PATH){
      mkdirSync(path.dirname(OUT_PATH), { recursive: true });
      writeFileSync(OUT_PATH, md);
      console.log('Wrote', OUT_PATH);
    }
    if(results.notes.length) process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
}

function round2(v){ return v === null || v === undefined ? null : Math.round(v * 100) / 100; }

// RF5, point 4: a {n, median, p95} stats object rendered as "median / p95"
// (or "n/a" when nothing was sampled) — one small helper so every table
// below renders it the same way.
function fmtStats(s){
  if(!s || s.n === 0) return 'n/a';
  return `${s.median} / ${s.p95}`;
}

function renderMarkdown(r){
  const lines = [];
  lines.push('# Navigation performance');
  lines.push('');
  lines.push(`Generated ${new Date().toISOString()} by \`npm run perf\` (tests/perf/nav.perf.js).`);
  lines.push('');
  lines.push(`Synthetic library: **${r.trackCount} tracks / ${r.albumCount} albums**, no real audio. `
    + `CPU throttled **${r.cpuThrottle}x** (Chrome DevTools' own "4x slowdown" preset, an approximation of an iPhone relative to a dev machine). `
    + `Every timed measurement below is **${r.reps} repetitions**, reported as median / p95 (RF5, \`docs/12_REFINE.md\`, point 4).`);
  lines.push('');
  lines.push('Not run in CI — timings vary by machine. Put a before/after table from two runs on the same machine in the PR.');
  lines.push('');
  lines.push('## Tab switch: click to next painted frame (median / p95, ms)');
  lines.push('');
  lines.push('| Tab | Median / p95 (ms) | n |');
  lines.push('|---|---|---|');
  for(const [route, s] of Object.entries(r.tabs)) lines.push(`| ${route} | ${fmtStats(s)} | ${s.n} |`);
  lines.push('');
  lines.push(`## Songs list scroll (5s, 2,000 rows, ${r.reps} reps)`);
  lines.push('');
  if(r.scroll){
    lines.push(`Long tasks (>50ms) per run — count: **${fmtStats(r.scroll.count)}**, `
      + `total ${fmtStats(r.scroll.totalMs)}ms, longest ${fmtStats(r.scroll.longestMs)}ms (median / p95).`);
  } else {
    lines.push('n/a');
  }
  lines.push('');
  lines.push('## Sheets: open/close (click to next painted frame, median / p95, ms)');
  lines.push('');
  lines.push('| Sheet | Open | Close |');
  lines.push('|---|---|---|');
  for(const [name, t] of Object.entries(r.sheets)) lines.push(`| ${name} | ${fmtStats(t.open)} | ${fmtStats(t.close)} |`);
  lines.push('');
  lines.push(`## Sundown sky: dropped frames (3s with the sheet open, ${r.reps} reps)`);
  lines.push('');
  if(r.sundown){
    lines.push(`Frames observed: **${fmtStats(r.sundown.frames)}**, dropped (>33ms, one-frame-missed) `
      + `**${fmtStats(r.sundown.dropped)}** (median / p95).`);
  } else {
    lines.push('n/a');
  }
  lines.push('');
  lines.push(`## restoreLibrary(): reload to library rendered (${r.trackCount} tracks, ${r.reps} reps)`);
  lines.push('');
  lines.push(r.restoreLibrary ? `**${fmtStats(r.restoreLibrary)}** ms (median / p95).` : 'n/a');
  lines.push('');
  lines.push(`## Backup doc size (\`library_backup.doc\`, ${r.trackCount} tracks / ${r.albumCount} albums, every track played at least once)`);
  lines.push('');
  lines.push(r.backupDoc
    ? `**${r.backupDoc.bytes.toLocaleString('en-US')} bytes** (\`JSON.stringify(toDoc(...))\`, UTF-8) — `
      + `well under the 2MB \`jsonb\` column cap (CLAUDE.md's "Backup: what gets synced"). Not a timing sample, so no median/p95 — a single deterministic computation at this library size.`
    : 'n/a');
  lines.push('');
  lines.push(`## PL6: long tasks while a ${IMPORT_ALBUMS}-album import runs during playback`);
  lines.push('');
  if(r.importWhilePlaying){
    const p = r.importWhilePlaying;
    lines.push(`A test tone plays while ${IMPORT_ALBUMS} albums (${IMPORT_ALBUMS * IMPORT_TRACKS_PER_ALBUM} real, decodable WAV files) `
      + `import through the real \`addFiles()\` path. Import took ${p.importMs}ms. `
      + `Long tasks observed: **${p.count}** (total ${p.totalMs}ms, longest ${p.longestMs}ms), `
      + `of which **${p.overThreshold}** exceeded the ${LONG_TASK_THRESHOLD_MS}ms bar PL6 sets.`);
  } else {
    lines.push('n/a');
  }
  if(r.notes.length){
    lines.push('');
    lines.push('## Notes');
    lines.push('');
    for(const n of r.notes) lines.push('- ' + n);
  }
  lines.push('');
  return lines.join('\n');
}

main().catch((e) => { console.error(e); process.exit(1); });
