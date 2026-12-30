/* ================= file import and tag reading =================
   addFiles()'s import loop (and its drag-and-drop file-walking helpers),
   the test tone, storeTrack(), and likely-duplicate detection. Byte-level
   tag/artwork parsing itself lives in src/library/tags/ — this module is
   "what to do with a File object," not "how to read one." One file at a
   time, the "Importing N of M" note, a failed file skipped (not aborting
   the batch), and new albums sealed once per batch (SEALED spec §2).
   BD4 (docs/38_BEFORE_THE_DOMAIN.md): the loop no longer awaits the
   BS.1770 loudness measurement (AU5, docs/16_AUDIO.md §4) or the
   hook-detection pass (AU12, §7) — both measured at 85-90% of a FLAC/MP3
   track's own per-file import time, almost all of it off-main-thread Worker
   round-trip but still serialized into the loop one file at a time. A newly
   imported track stores with those fields unset and syncAfterImportChange()
   kicks off thumbs.js's existing healAnalysis() idle pass to fill them in
   once the batch ends. */
import { S } from '../state.js';
import { albumKey, trackIdentityKey } from '../record-art/tiers.js';
import { isSplitKey } from './album-key.js';
import { setPathNote, setRecordNote } from '../ui/path-note.js';
import { isZipName, ZipError } from './zip.js';
import { unpackZip, songsYouHave, askBetterCopy, zipSummary, specOf, NOT_SAVED_WHY } from './zip-import.js';
import { ensureContext, decodeAudioFile } from '../audio/engine.js';
import { touchLRU, decodedBytesFor, DECODE_MAX_BYTES } from '../player/buffers.js';
import { setQueue } from '../player/queue.js';
import { allIdx } from './model.js';
import { storage, tracks, lyrics, meta as metaStore } from '../storage/repo.js';
import { readHeader, readTags, readDetails, findArtworkBlob, emptyDetails } from './tags/index.js';
import { READ_VERSION } from './tags/version.js';
import { openDuplicatesSheet } from './duplicates-ui.js';
import { findNewEditions, saveEditionAnswer } from './editions.js';
import { isSingleCopyOf } from './singles.js';
import { loadDiscography } from './discography.js';
import { askNewEditions } from './editions-ui.js';
import { loadOverlayFor } from './edit.js';
import { deleteTracks, formatBytes } from './delete.js';
import { readUsage } from '../storage/usage.js';
import { rebuildPeopleIndex } from './credits.js';
import { logError } from '../util/debug-log.js';
import { inTime, cantReach, patience } from '../util/async.js';
import { persistSealedAlbums } from './sealed.js';
import { queueSave } from '../storage/meta.js';
import { invalidateCrateModel } from '../crate/model.js';
import { healCrateArt } from '../crate/tiers.js';
import { healAnalysis, updateAlbumSplits } from './thumbs.js';
import { renderTracks } from './view.js';
import { reconcileImportedTrack } from '../sync/backup.js';
import { isPageImageName, isBackCoverName, isFrontCoverName, groupSidecarCandidatesByAlbumFolder, isLrcName, lrcPairKey } from './sidecar.js';
import { parseLrc, hasWords } from '../lyrics/lrc.js';
import { folderCoverPicker } from './folder-cover.js';
import { albumBackCoverIsUnset, setAlbumBackCoverImage } from '../gatefold/back-cover.js';

// Likely-duplicate match: same normalized artist+album+title identity,
// within a small duration tolerance — never auto-merged, only surfaced
// (see PLAYBACK/IMPORT spec §6).
export const DUP_DURATION_TOLERANCE_SEC = 2;
// MZF-1 rule 6 (library/singles.js): the same song on its single and on
// its album counts too, so the sheet asks once whether to keep both.
export function findDuplicateTrack(newTags, newDuration){
  const key = trackIdentityKey({tags:newTags});
  return S.tracks.find(t => trackIdentityKey(t) === key &&
    Math.abs((t.duration||0) - (newDuration||0)) <= DUP_DURATION_TOLERANCE_SEC)
    || S.tracks.find(t => isSingleCopyOf(newTags, t, newDuration, DUP_DURATION_TOLERANCE_SEC));
}

// Walks a dropped selection (files and/or folders) via the DataTransferItem
// entry API — the drag-and-drop analog of the folder <input webkitdirectory>
// picker (see PLAYBACK/IMPORT spec §2).
function readDirEntries(dirReader){
  return new Promise((resolve, reject) => dirReader.readEntries(resolve, reject));
}
async function walkEntry(entry, out){
  if(!entry) return;
  if(entry.isFile){
    const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
    out.push(file);
  } else if(entry.isDirectory){
    const reader = entry.createReader();
    let batch;
    do{
      batch = await readDirEntries(reader);
      for(const child of batch) await walkEntry(child, out);
    }while(batch.length);
  }
}
export async function filesFromDataTransferItems(items){
  const entries = Array.from(items).map(it => it.webkitGetAsEntry && it.webkitGetAsEntry()).filter(Boolean);
  const out = [];
  for(const entry of entries) await walkEntry(entry, out);
  return out;
}

// RF7 (docs/12_REFINE.md): the one decision addFiles()'s own sealing step
// actually makes, pulled out pure and exported so it's unit-testable
// without the real AudioContext.decodeAudioData the rest of addFiles()
// needs — the same "extract the pure core" shape this codebase already
// uses wherever the surrounding function can't be tested directly (e.g.
// scrub.js's angleDelta, gatefold/view.js's gatefoldSideSplits).
export function shouldSealOnImport(albumName, aid, isFirstImport, existingAlbumIds){
  return !isFirstImport && albumName !== 'Unknown Album' && !existingAlbumIds.has(aid);
}

// The first few file names, then how many more: a message on screen has
// room for a handful, not for every file in a large folder.
function nameList(names, max = 5){
  if(names.length <= max) return names.join(', ');
  return names.slice(0, max).join(', ') + ' and ' + (names.length - max) + ' more';
}

// Songs that play now but aren't stored.
const notSavedNote = names => 'Not saved: ' + nameList(names) + '. ' + NOT_SAVED_WHY;

// One pick at a time: a second waits for the first, so a zip picked twice
// finds its songs already here.
let adding = Promise.resolve();
export function addFiles(list){
  const picked = Array.from(list).filter(f => f.size > 0), next = () => addPicked(picked);
  return (adding = adding.then(next, next));
}

// Zips first, one record at a time (docs/75_ZIP_IMPORT.md), then any loose
// files as before.
async function addPicked(picked){
  const first = S.tracks.length === 0;
  const zips = picked.filter(f => isZipName(f.name));
  if(zips.length) await addZips(zips, first);
  const loose = picked.filter(f => !isZipName(f.name));
  if(loose.length) await addBatch(loose, { first });
}

// null when the phone won't say: then nothing is checked, as ever
const roomLeft = () => inTime(readUsage(), 5).catch(() => null);

let landed = null;
// wiring/import.js: what the crate does once a zip's record is in.
export function onZipLanded(fn){ landed = fn; }

let zipArt = [];   // the last zips' cover URLs, let go when the next ones start
async function addZips(zips, first){
  zipArt.forEach(url => URL.revokeObjectURL(url));
  zipArt = [];
  const before = new Set(S.tracks.map(albumKey)), done = [], batch = [];
  for(let n = 0; n < zips.length; n++){
    try{ done.push(await addZip(zips[n], { n: n + 1, of: zips.length, first, batch })); }
    catch(e){ logError('zip import', e); done.push({ code: 'failed', file: zips[n].name }); }   // the next zip still opens
  }
  // MZF-1 rule 7, as for any other import: a new edition is asked about once
  await loadDiscographies(batch, before);
  const editions = findNewEditions(S.tracks, batch, before);
  if(editions.length){
    setPathNote('', false, 'done');   // the question takes the message's place
    await new Promise(resolve => askNewEditions(editions, answerNewEdition, resolve));
  }
  done.forEach(z => { if(z.tags) z.albumId = albumKey({ tags: z.tags }); });
  if(landed) landed(zipSummary(done));
}

async function addZip(file, { n, of, first, batch }){
  const z = await unpackZip(file);
  if(z.art) zipArt.push(z.art);
  if(z.code) return z;
  const lead = of > 1 ? 'Record ' + n + ' of ' + of : '';
  const step = (i, total) => setRecordNote({ art: z.art, title: z.album, part: i / Math.max(1, total),
    sub: (lead ? lead + ' · ' : '') + 'Adding ' + i + ' of ' + total });
  setRecordNote({ art: z.art, title: z.album, part: 0, sub: lead || 'Opening the zip' });
  // Songs you already have as good or better stay in the zip, unasked;
  // better ones are asked about once, for the whole record.
  let found;
  try{ found = await songsYouHave(z); }
  catch(e){ if(cantReach(e)) return Object.assign(z, { code: 'unread' }); throw e; }
  const { fresh, better, mine } = found;
  const bytes = fresh.concat(better.map(b => b.file)).reduce((sum, f) => sum + f.size, 0);
  const usage = await roomLeft(), free = usage ? Math.max(0, usage.quota - usage.usage) : Infinity;
  if(bytes > free) return Object.assign(z, { code: 'space', bytes, free });
  if(better.length){
    z.spec = specOf(better[0].meta);
    if(await askBetterCopy({ art: z.art, title: z.album, mine, theirs: z.spec }) === 'use') await useBetterCopies(z, better, step);
    else if(!fresh.length) return Object.assign(z, { code: 'kept' });
  }
  if(fresh.length){
    const r = await addBatch(fresh.concat(z.beside), { first, step });
    batch.push(...r.batch);
    z.added = r.batch.length;
    z.broken.push(...r.broken);
    z.stalled.push(...r.stalled);
    z.unplayable = r.failed.filter(name => !r.broken.includes(name));
    z.tooLong = r.tooLong; z.notSaved = r.notSaved;
    if(r.batch.length){ z.tags = r.batch[0].tags; z.album = z.tags.album; }
    else if(!z.replaced && z.unplayable.length === fresh.length) z.code = 'format';
    else if(!z.replaced && z.stalled.length === fresh.length) z.code = 'unread';
  }
  if(!fresh.length && !better.length) z.code = 'have';
  return z;
}

async function useBetterCopies(z, better, step){
  for(let i = 0; i < better.length; i++){
    step(i + 1, better.length);
    try{
      if(await inTime(replaceAudio(better[i].mine, await better[i].load()), patience(better[i].file.size))) z.replaced++;
      else z.notSaved.push(better[i].file.name);
    }catch(e){ (cantReach(e) ? z.stalled : z.broken).push(better[i].file.name); }   // yours stays
  }
  syncAfterImportChange();
}

// `opts.step`: set for a zip's own songs. Their progress shows as one
// record, and what went wrong is returned for addZips() to say once.
// `opts.first`: the library was empty when this pick began (RF7, below).
async function addBatch(list, { first, step }){
  const allFiles = Array.from(list).filter(f => f.size > 0);
  if(!allFiles.length) return;
  // BD10 (docs/38_BEFORE_THE_DOMAIN.md): a sidecar back-cover image (named
  // back/back cover/backcover/back_cover/back-cover/rear/rear cover/tray/
  // inlay, any leading track-number prefix ignored) beside a folder
  // import's audio files never reaches the decode loop below (it'd just
  // fail it as "could not decode") -- pulled out first, matched to an
  // album by shared folder once this batch's audio files are known. The
  // plain file picker (#file, accept="audio/*,...") can never hand this
  // any image in the first place -- only a folder pick (#folderFile, no
  // type filter) can, so there is nothing to do for an individual-file
  // pick (point 5 of this step).
  const backCoverCandidates = [];
  // HD3 (docs/42_SHARP.md): a folder's own front-cover image (cover.jpg,
  // folder.jpg, front.jpg...) is pulled out the same way, rather than
  // reaching the decode loop and being listed under "Could not decode" --
  // folder-cover.js decides, per track, whether it replaces the art
  // inside the file.
  const frontCoverCandidates = [];
  // LY3 (docs/43_LYRICS.md): a .lrc lyrics file beside a song is paired
  // with it by name (sidecar.js's lrcPairKey()) and saved once that song is
  // stored, instead of reaching the decode loop as "could not decode".
  const lrcByKey = new Map();
  const files = allFiles.filter(f => {
    if(isLrcName(f.name)){ lrcByKey.set(lrcPairKey(f.webkitRelativePath, f.name), f); return false; }
    if(!isPageImageName(f.name)) return true;
    if(isBackCoverName(f.name)){ backCoverCandidates.push(f); return false; }
    if(isFrontCoverName(f.name)){ frontCoverCandidates.push(f); return false; }
    return true;
  });
  const artFor = folderCoverPicker(frontCoverCandidates);
  if(!files.length) return;
  // BD5 (docs/38_BEFORE_THE_DOMAIN.md): a batch that plainly won't fit never
  // starts at all, rather than failing file by file partway through once
  // storage actually runs out. readUsage() returning null (unsupported)
  // means there's nothing to check against, so the import proceeds exactly
  // as it always has.
  const usage = step ? null : await roomLeft();   // addZip() has checked its own
  if(usage){
    const pickedBytes = allFiles.reduce((sum, f) => sum + (f.size || 0), 0);
    const freeBytes = Math.max(0, usage.quota - usage.usage);
    if(pickedBytes > freeBytes){
      setPathNote('These files need ' + formatBytes(pickedBytes) + ' and Miziki has ' + formatBytes(freeBytes) + ' free on this device.', true);
      return;
    }
  }
  // BD10: audio file's own folder -> the album it belongs to, built up as
  // the loop below decodes each file -- the only way to know which album
  // a sidecar back-cover candidate's shared folder actually belongs to.
  // Tags, not ids: an id is only final once the batch is in (settleAlbums()).
  const folderTags = new Map();
  const failed = [];
  const broken = [];   // of those, the ones damaged inside a zip
  const stalled = [];   // the phone stopped answering for these: adding them again may do it
  // BD3: stored with tags but never decoded -- too long to safely decode
  // in the web build. Named separately from `failed` since nothing about
  // these actually failed; they're just waiting for the native build.
  const tooLong = [];
  // BD5 (docs/38_BEFORE_THE_DOMAIN.md): storeTrack() returning false used
  // to be silent -- the track still played for this session (t.stored
  // stays false, t.blob stays in memory) but nothing said the file never
  // actually reached disk, so it was gone the moment the tab closed with
  // no warning at all.
  const notSaved = [];
  // an album not already in the library when this batch starts is "new" —
  // sealed once, regardless of how many of its files land in this same
  // batch (SEALED spec §2); loose tracks have no release identity to seal
  const existingAlbumIds = new Set(S.tracks.map(albumKey));
  const albumIdsBefore = new Set(existingAlbumIds), batch = [];
  // RF7 (docs/12_REFINE.md): a literally-empty library opens unwrapped —
  // "new" is supposed to mean "arrived after the library already had
  // something in it," not "arrived ever," so the very first import seals
  // nothing. Any later batch (the library has at least one track before
  // it starts, even if that track came from this same first batch's
  // earlier files) seals exactly as before.
  const isFirstImport = first;
  // LB1 (docs/36A_LIBRARY_AND_LAUNCH.md, decision 1): a possible duplicate
  // no longer pauses the loop to ask -- it's collected here with everything
  // finishDuplicateTrack() (below) needs to finish building it, and the
  // file is skipped for now. Its decoded audio is not kept: a four-minute
  // song is about 85 MB, and the sheet waits as long as it's left open.
  // Every other file keeps importing. Once the whole batch is in,
  // addFiles() opens one sheet for every item still in this list, instead
  // of asking once per file.
  const pendingDupes = [];
  let i = 0, inARow = 0;
  for(const f of files){
    i++;
    if(step) step(i, files.length);
    else setPathNote('Importing ' + i + ' of ' + files.length + ' — ' + f.name, false, 'progress');
    const id = f.name + '|' + f.size + '|' + (f.lastModified || 0);
    if(S.tracks.some(t => t.id === id)) continue;              // already in the library
    const lrcFile = lrcByKey.get(lrcPairKey(f.webkitRelativePath, f.name)) || null;
    try{
      const secs = patience(f.size);
      const raw = await inTime(f.arrayBuffer(), secs);
      const meta = readHeader(raw);
      // tags, artwork and a keepable copy of the file, all before
      // decodeAudioData detaches the buffer out from under us
      const tags = f.fixTags ? f.fixTags(readTags(raw, f.name)) : readTags(raw, f.name);
      const details = readDetails(raw);
      // BD10/HD3: this file's own folder (dirname of its webkitRelativePath,
      // '' for a flat pick) -- where a sidecar cover would sit
      const dir = (f.webkitRelativePath || '').split('/').slice(0, -1).join('/');
      const artBlob = await artFor(dir, findArtworkBlob(raw));
      const fileBlob = new Blob([raw], {type: f.type || 'application/octet-stream'});
      // BD3 (docs/38_BEFORE_THE_DOMAIN.md): a file long enough to decode
      // into an unmanageable amount of memory never reaches decodeAudioFile()
      // at all -- only possible where the header itself gives an exact
      // duration (FLAC/WAV today; readHeader() leaves durationSec null
      // for every other format, so those still decode as before this
      // step -- the native build, which streams instead of decoding
      // whole, covers the rest).
      const tooLongToDecode = meta.durationSec != null &&
        decodedBytesFor(meta.durationSec, meta.ch || 2, S.ctx ? S.ctx.sampleRate : 48000) > DECODE_MAX_BYTES;
      // AU3 (docs/16_AUDIO.md §2.3): the context is created once, at the
      // device's own fixed rate — decodeAudioData resamples to it
      // regardless of the file's own rate, so there's no rate to pass here.
      // Decoded on a disposable OfflineAudioContext, not the live S.ctx, so
      // a big import batch can't contend with whatever is already playing
      // — see decodeAudioFile()'s own comment.
      const buffer = tooLongToDecode ? null : await inTime(decodeAudioFile(raw), secs);
      // Encoder delay/padding sample counts are expressed at the file's own
      // native rate — converting to seconds here keeps everything else
      // (t.duration, startSource's offsets) rate-independent. Lossless
      // formats and files with no/malformed gapless tag get zero trim,
      // which is exactly standard playback (see PLAYBACK spec §1). A file
      // too long to decode has no buffer to trim against, so its duration
      // is the header's own, untrimmed.
      const gaplessRate = meta.rate || (buffer && buffer.sampleRate);
      const gaplessDelaySec = (!tooLongToDecode && meta.gapless) ? meta.gapless.delay / gaplessRate : 0;
      const gaplessPaddingSec = (!tooLongToDecode && meta.gapless) ? meta.gapless.padding / gaplessRate : 0;
      const trimmedDuration = buffer
        ? Math.max(0, buffer.duration - gaplessDelaySec - gaplessPaddingSec)
        : (meta.durationSec || 0);
      // BD4 (docs/38_BEFORE_THE_DOMAIN.md): loudness/hook measurement (AU5,
      // docs/16_AUDIO.md §4; AU12, §7) no longer happens inline here — it's
      // 85-90% of a track's own import time (measured in that plan's own
      // BD4 section) and was serializing the whole analysis worker
      // round-trip into the per-file loop. details.loudness/hookStart/
      // hookEnd are simply left unset, the same "absent means unknown"
      // posture every optional details field already has (and the same
      // posture a track too long to decode already took before this step);
      // syncAfterImportChange() below starts the existing healAnalysis()
      // idle pass once the batch ends to fill them in.
      if(!buffer) tooLong.push(f.name);
      const dup = !step && findDuplicateTrack(tags, trimmedDuration || (buffer && buffer.duration) || 0);
      if(dup){
        // The matched existing track is already in the library, so the
        // album it belongs to is never "new" -- BD10's folder->album
        // back-cover mapping doesn't need to wait on Keep/Replace/Skip
        // either way, so it's recorded now same as a normal track's own.
        folderTags.set(dir, tags);
        pendingDupes.push({
          id, tags, details, gaplessDelaySec, gaplessPaddingSec,
          duration: trimmedDuration || (buffer && buffer.duration) || 0,
          sizeBytes: raw.byteLength, artBlob, fileBlob, fileName: f.name, existingTrack: dup, lrcFile,
          // normalized the same way the non-duplicate path below builds
          // its own t.meta -- finishDuplicateTrack() uses this as-is.
          meta: {
            codec: meta.codec || 'Audio',
            rate: meta.rate || (buffer && buffer.sampleRate) || null,
            bits: meta.bits || null,
            lossless: meta.lossless === true,
            ch: meta.ch || (buffer && buffer.numberOfChannels) || null,
          },
        });
        continue;
      }
      const t = {
        id, addedAt: Date.now(),
        name: tags.title, tags, details, buffer,
        duration: trimmedDuration || (buffer && buffer.duration) || 0,
        gaplessDelaySec, gaplessPaddingSec, sizeBytes: raw.byteLength,
        art: artBlob ? URL.createObjectURL(artBlob) : null,
        artBlob, blob: fileBlob, stored: false,
        meta: {
          codec: meta.codec || 'Audio',
          rate: meta.rate || (buffer && buffer.sampleRate) || null,
          bits: meta.bits || null,
          lossless: meta.lossless === true,
          ch: meta.ch || (buffer && buffer.numberOfChannels) || null
        }
      };
      await inTime(loadOverlayFor(t), secs);
      S.tracks.push(t); batch.push(t);
      inARow = 0;
      if(buffer) touchLRU(S.tracks.length - 1);
      // a backed-up edit/playlist entry that arrived (via sync) before this
      // exact file ever did ("music re-added later") waits by identity key
      // until this moment to attach
      reconcileImportedTrack(t);
      {
        const aid = albumKey(t);
        if(shouldSealOnImport(tags.album, aid, isFirstImport, existingAlbumIds)){ S.sealed.add(aid); existingAlbumIds.add(aid); }
        // BD10: this file's own folder (`dir`, above) is where a sidecar
        // back-cover image would live, so the back-cover group keyed by
        // that same folder belongs to this track's album.
        folderTags.set(dir, tags);
      }
      if(await inTime(storeTrack(t, fileBlob), secs).catch(() => false)){
        t.stored = true;
        t.blob = null;            // it lives on disk now; no need to hold it in memory
        t.artBlob = null;
        await inTime(storeLrc(t.id, lrcFile), secs).catch(() => {});
      } else {
        notSaved.push(f.name);
      }
    }catch(err){
      if(cantReach(err)){
        stalled.push(f.name);
        // two running means the phone has let go of the file: the rest
        // would each wait their turn for nothing
        if(++inARow > 1){ stalled.push(...files.slice(i).map(x => x.name)); break; }
        continue;
      }
      inARow = 0;
      if(err instanceof ZipError) broken.push(f.name);
      // one bad file should never stop the rest of the batch — note it and
      // move on, then summarize every failure once the batch is done
      failed.push(f.name);
    }
  }
  try{
    await inTime(settleAlbums(batch, isFirstImport, albumIdsBefore), patience());
    const folderAlbumIds = new Map([...folderTags].map(([dir, tags]) => [dir, albumKey({tags})]));
    await inTime(storeBackCoverCandidates(backCoverCandidates, folderAlbumIds), patience());
  }catch(e){ logError('import finish', e); }   // the songs are in either way
  syncAfterImportChange();
  if(step) return { batch, failed, broken, stalled, tooLong, notSaved };
  if(failed.length || stalled.length || tooLong.length || notSaved.length){
    let note = 'Imported ' + (files.length - failed.length - stalled.length - tooLong.length) + ' of ' + files.length + '.';
    if(stalled.length) note += ' Didn’t finish: ' + nameList(stalled) + '. Add ' + (stalled.length > 1 ? 'them' : 'it') + ' again.';
    if(failed.length) note += ' Could not decode: ' + nameList(failed)
      + '. This browser may not support that format — WAV works everywhere, and FLAC works in Safari and Chrome.';
    if(tooLong.length) note += ' Too long to play in the web version of Miziki: ' + nameList(tooLong) + '.';
    if(notSaved.length) note += ' ' + notSavedNote(notSaved);
    setPathNote(note, true);
  } else {
    setPathNote('', false, 'done');
  }
  const askDupes = () => {
    if(!pendingDupes.length) return;
    const imported = files.length - failed.length - stalled.length - pendingDupes.length;
    openDuplicatesSheet(pendingDupes, imported, async (resolved) => {
      const left = { unsaved: [], kept: [] };
      for(const { item, choice } of resolved){
        const how = await finishDuplicateTrack(item, choice, isFirstImport, existingAlbumIds);
        if(how) left[how].push(item.fileName);
      }
      await updateAlbumSplits();
      syncAfterImportChange();
      const notes = [];
      if(left.kept.length) notes.push('No room for the new copy of ' + nameList(left.kept) + ', so yours stays.');
      if(left.unsaved.length) notes.push(notSavedNote(left.unsaved));
      if(notes.length) setPathNote(notes.join(' '), true);
    });
  };
  // MZF-1 rule 7 (library/editions.js): a new edition of a record you have
  // is asked about first, once, then any possible duplicates.
  await loadDiscographies(batch, albumIdsBefore);
  const editions = findNewEditions(S.tracks, batch, albumIdsBefore);
  if(editions.length) askNewEditions(editions, answerNewEdition, askDupes);
  else askDupes();
}

// MZF-1 PR 8 (library/discography.js): the artists of this batch's new
// albums, looked up in the shared MusicBrainz cache so a new edition is
// found exactly. Waits DISCOGRAPHY_WAIT_MS at most; without an answer the
// edition words alone decide, as before.
const DISCOGRAPHY_WAIT_MS = 8000;
async function loadDiscographies(batch, before){
  const artists = new Set();
  batch.forEach(t => { if(!before.has(albumKey(t)) && t.tags.album !== 'Unknown Album') artists.add(t.tags.albumArtist || t.tags.artist); });
  if(!artists.size) return;
  const all = Promise.all([...artists].slice(0, 5).map(a => loadDiscography(a).catch(() => null)));
  await Promise.race([all, new Promise(r => setTimeout(r, DISCOGRAPHY_WAIT_MS))]);
}

// MZF-1 rule 7: the answer to "A new edition of …". Added, the edition's
// songs join the record (album-key.js's albumKey()), the copies you already
// had stay and the new ones go, a remaster's file replaces your copy's
// audio under your copy's own id, and the record isn't sealed again.
export async function answerNewEdition(plan, choice){
  saveEditionAnswer(plan.key, choice === 'add' ? plan.baseKey : '');
  await metaStore.put('albumEditions', S.albumEditions);
  if(choice !== 'add') return;
  S.sealed.delete(plan.key);
  const drop = plan.copies.map(t => t.id);
  for(const { fresh, mine } of plan.remasters){
    if(S.tracks.indexOf(mine) !== S.index && await replaceAudio(mine, fresh)) drop.push(fresh.id);
  }
  await deleteTracks(drop);
  await updateAlbumSplits();
  syncAfterImportChange();
}

// Puts `fresh`'s file in place of `mine`'s, keeping mine's id, tags, art
// and history; the heal pass measures the new audio again.
async function replaceAudio(mine, fresh){
  if(!storage.available()) return false;
  const blob = fresh.blob || await tracks.audio(fresh.id);
  if(!blob) return false;
  const details = Object.assign({}, mine.details || {});
  ['loudness', 'hookStart', 'hookEnd', 'headSilenceSec', 'tailSilenceSec'].forEach(k => { delete details[k]; });
  const now = { duration: fresh.duration, meta: fresh.meta, gaplessDelaySec: fresh.gaplessDelaySec || 0,
    gaplessPaddingSec: fresh.gaplessPaddingSec || 0, sizeBytes: fresh.sizeBytes || 0, details };
  // Stored first: a copy that didn't fit leaves yours as it was.
  if(!await tracks.update(mine.id, rec => { Object.assign(rec, now, { blob }); })) return false;
  Object.assign(mine, now, { buffer: S.tracks.indexOf(mine) === S.index ? mine.buffer : null });   // the song that's on plays out as it is
  return true;
}

// Two artists' records on one title can only be told apart once their songs
// are all in. One that turns out to be new is sealed like any other: the
// loop above took it for the record that already had the title.
async function settleAlbums(batch, isFirstImport, albumIdsBefore){
  await updateAlbumSplits();
  batch.forEach(t => {
    const id = albumKey(t);
    if(isSplitKey(id) && shouldSealOnImport(t.tags.album, id, isFirstImport, albumIdsBefore)) S.sealed.add(id);
  });
}

// The same five bookkeeping steps the import loop above used to reach only
// once, at the very end -- also re-run once a possible duplicate's
// Keep/Replace/Skip choice has actually landed any new track(s) (see
// finishDuplicateTrack() below), since those arrive after addFiles()'s own
// first call already ran. Cheap and idempotent either way.
function syncAfterImportChange(){
  rebuildPeopleIndex();
  invalidateCrateModel();
  renderTracks();
  queueSave();
  persistSealedAlbums();
  MizikiSocial.libraryChanged();
  healCrateArt().catch(() => {});   // resumable — only the newly-imported albums are missing a tier
  // BD4: fills in the loudness/hook fields this batch's own loop left
  // unset — same idle pass restoreLibrary() already runs at boot,
  // already resumable and already gated on t.stored && t.details.
  healAnalysis().catch(() => {});
  if(S.index < 0 && S.tracks.length) setQueue(allIdx(), 0, false);
}

// BD10 (docs/38_BEFORE_THE_DOMAIN.md): matches this batch's own sidecar
// back-cover candidates to the album(s) they sat beside, same by-folder
// grouping booklet pages used to use (sidecar.js, moved there by BD9 for
// exactly this). An album that already has a back cover -- a photo, or a
// deliberate "Use Miziki default" tombstone -- is left alone (point 4);
// several same-folder candidates pick the largest file, on the theory
// that a scanned back cover is rarely the smallest image in its own
// folder. Auto-detected, so setAlbumBackCoverImage() is told never to
// claim or upload it (point 3).
async function storeBackCoverCandidates(candidates, folderAlbumIds){
  if(!candidates.length) return;
  const groups = groupSidecarCandidatesByAlbumFolder(candidates.map(f => ({
    name: f.name, relativePath: f.webkitRelativePath, file: f,
  })));
  for(const [folder, group] of groups){
    const albumId = folderAlbumIds.get(folder);
    if(!albumId) continue;
    if(!(await albumBackCoverIsUnset(albumId))) continue;
    const largest = group.reduce((a, b) => (b.file.size > a.file.size ? b : a));
    await setAlbumBackCoverImage(albumId, largest.file, { autoDetected: true });
  }
}

// Finishes exactly what addFiles()'s own loop would have done for a
// duplicate file, now that its choice is known -- 'skip' leaves it out
// entirely, and 'replace'/'keep' build and add the track exactly as a
// non-duplicate file would have. 'replace' then removes the matched existing
// track, only once the new one is safely stored: with no room for it, yours
// stays. Resolves 'unsaved' when it plays now but isn't stored, 'kept' when
// yours stayed instead, else null. `isFirstImport`/
// `existingAlbumIds` are addFiles()'s own per-batch state, passed through
// rather than closed over, so this stays a plain top-level function.
async function finishDuplicateTrack(item, choice, isFirstImport, existingAlbumIds){
  if(choice === 'skip') return null;
  const t = {
    id: item.id, addedAt: Date.now(),
    name: item.tags.title, tags: item.tags, details: item.details,
    buffer: null,   // decoded when it's played (player/buffers.js), like any stored song
    duration: item.duration,
    gaplessDelaySec: item.gaplessDelaySec, gaplessPaddingSec: item.gaplessPaddingSec, sizeBytes: item.sizeBytes,
    art: item.artBlob ? URL.createObjectURL(item.artBlob) : null,
    artBlob: item.artBlob, blob: item.fileBlob, stored: false,
    meta: item.meta,
  };
  await loadOverlayFor(t);
  const saved = await storeTrack(t, item.fileBlob);
  if(!saved && storage.available() && choice === 'replace'){
    if(t.art) URL.revokeObjectURL(t.art);
    return 'kept';
  }
  S.tracks.push(t);
  reconcileImportedTrack(t);
  const aid = albumKey(t);
  // Always a no-op in practice: `aid` was already in existingAlbumIds
  // before this batch even started (a duplicate only exists because its
  // album's existing track is already in the library) -- kept so this
  // stays exactly the same decision shouldSealOnImport makes for every
  // other track, rather than a special case for this path.
  if(shouldSealOnImport(t.tags.album, aid, isFirstImport, existingAlbumIds)){ S.sealed.add(aid); existingAlbumIds.add(aid); }
  if(saved){
    t.stored = true;
    t.blob = null;
    t.artBlob = null;
    await storeLrc(t.id, item.lrcFile);
  }
  if(choice === 'replace') await deleteTracks([item.existingTrack.id]);
  return saved || !storage.available() ? null : 'unsaved';
}

// LY3 (docs/43_LYRICS.md): saves a paired .lrc file's own text to the
// `lyrics` store under its song's id, only once the song itself is stored
// (a session-only track would leave a row nothing points to). A file with
// no words in it, or far too big to be lyrics, is skipped; so is one that
// can't be read, without failing the song it sat beside.
const LRC_MAX_BYTES = 512 * 1024;
async function storeLrc(id, file){
  if(!file || !(file.size > 0) || file.size > LRC_MAX_BYTES) return;
  try{
    const text = (await file.text()).replace(/^\uFEFF/, '');
    const parsed = parseLrc(text);
    if(hasWords(parsed)) await lyrics.put({ id, text, timed: parsed.timed, source: 'lrc' });
  }catch(_e){ /* the song still imports; it just has no .lrc lyrics */ }
}

function makeTestTone(){
  const rate = 48000, dur = 12, ctx = S.ctx;
  const buf = ctx.createBuffer(2, rate*dur, rate);
  const chord = [110, 164.81, 220, 261.63, 329.63, 440];
  for(let ch=0; ch<2; ch++){
    const d = buf.getChannelData(ch);
    for(let i=0;i<d.length;i++){
      const t = i/rate; let v = 0;
      chord.forEach((f,k)=>{
        const det = 1 + (ch? 0.0012 : -0.0012)*(k+1);
        const env = 0.5 + 0.5*Math.sin(2*Math.PI*(0.09*(k+1))*t - 1.2);
        v += Math.sin(2*Math.PI*f*det*t) * env / chord.length;
        v += 0.14*Math.sin(4*Math.PI*f*det*t) * env / chord.length;
      });
      const fade = Math.min(1, t/1.5, (dur-t)/1.5);
      d[i] = v * 0.42 * fade;
    }
  }
  return buf;
}

export async function addTestTone(){
  if(S.tracks.some(t=>t.id==='miziki:testtone')) return;
  await ensureContext();
  const buf = makeTestTone();
  S.tracks.push({id:'miziki:testtone', addedAt:Date.now(), name:'Test tone — Dm9 pad',
    buffer:buf, duration:buf.duration, art:null, artBlob:null, blob:null, stored:false,
    tags:{title:'Test tone — Dm9 pad', artist:'Miziki', album:'Bench Tones',
          albumArtist:'Miziki', track:1, disc:0},
    details: emptyDetails(),
    meta:{codec:'Generated', rate:48000, bits:32, ch:2, lossless:true}});
  touchLRU(S.tracks.length - 1);
  renderTracks();
  if(S.index < 0) setQueue(allIdx(), S.tracks.length-1, false);
}

export async function storeTrack(t, blob){
  if(!storage.available()) return false;
  const artBlob = t.artBlob || null;
  // always the embedded tags, never the overlay-resolved ones — the overlay
  // already lives in its own store and is re-applied on every load
  const ok = await tracks.put({id:t.id, blob, art:artBlob, tags:(t.embeddedTags || t.tags), details:t.details || null, meta:t.meta,
    duration:t.duration, gaplessDelaySec:t.gaplessDelaySec || 0, gaplessPaddingSec:t.gaplessPaddingSec || 0,
    addedAt:t.addedAt, sizeBytes:t.sizeBytes || 0, read:READ_VERSION});
  return ok;
}
