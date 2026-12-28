import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readHeader, readTags, readDetails, findArtworkBlob } from '../../src/library/tags/index.js';

// import.js has temporary circular imports back to main.js (rule 8 in
// CLAUDE.md), plus real imports (queue.js, buffers.js, edit.js, delete.js)
// that themselves pull in transport.js/clock.js/sleep-timer.js/engine.js,
// and those in turn need more of main.js's DOM-dependent top level.
// findDuplicateTrack and DUP_DURATION_TOLERANCE_SEC don't touch any of
// that — they only read S.tracks — but loading import.js at all means
// stopping the chain at the door, the same approach as
// engine.test.js/queue.test.js. queue.js's own real chain now reaches
// skipWithLift(), which imports REDUCED from util/motion.js -- read once,
// at module load, from window.matchMedia.
globalThis.window = { matchMedia(){ return { matches: false, addEventListener(){} }; } };
// Since step 7d, import.js's own renderTracks import, edit.js's
// exitSelectMode import (reached via import.js's real loadOverlayFor
// import, step 5d) and credits.js's songRow import (reached via
// import.js's real rebuildPeopleIndex import, step 5e) are all real ones
// from src/library/view.js instead of main.js — mocked directly here,
// same "stop the chain at the door" reasoning as the rest of this file.
mock.module(new URL('../../src/library/view.js', import.meta.url).href, {
  namedExports: { renderTracks(){}, exitSelectMode(){}, songRow(){}, updateTrackRow(){ return false; } },
});
// RF23 (docs/12_REFINE.md): credits.js's new, one-directional import of
// openFriendStore (social/screens/friend-store.js) would otherwise reach
// that module's own real chain (profile/storefront.js and everything past
// it) via import.js's own real rebuildPeopleIndex import — stopped at that
// new edge, the same way tests/unit/credits.test.js does.
mock.module(new URL('../../src/social/screens/friend-store.js', import.meta.url).href, {
  namedExports: { openFriendStore(){} },
});
// Since step 7c, import.js's invalidateCrateModel/healCrateArt imports and
// edit.js's/delete.js's deleteCrateArtTiers/buildCrateTier imports are real
// ones from src/crate/model.js/tiers.js instead of main.js — mocked
// directly here, same "stop the chain at the door" reasoning (crate/
// model.js's own real chain reads window.devicePixelRatio via crate/
// constants.js at module load, which there's no browser for here).
mock.module(new URL('../../src/crate/tiers.js', import.meta.url).href, {
  namedExports: {
    healCrateArt: async () => {},
    deleteCrateArtTiers: async () => {}, buildCrateTier: async () => {},
  },
});
mock.module(new URL('../../src/crate/model.js', import.meta.url).href, {
  namedExports: { invalidateCrateModel(){} },
});
// Since step 7b, queue.js's five screen/ceremony functions, edit.js's/
// delete.js's renderMiniPlayer, delete.js's clearSpinDown, delete.js's/
// credits.js's closePlayer and credits.js's showRoute all moved off
// main.js into real src/shell/ modules — mocked there directly instead,
// same "stop the chain at the door" reasoning as the rest of this file.
mock.module(new URL('../../src/shell/start-sequence.js', import.meta.url).href, {
  namedExports: { runStartSequence: async () => {} },
});
mock.module(new URL('../../src/shell/player-overlay.js', import.meta.url).href, {
  namedExports: { openPlayerViaSheet(){}, closePlayer(){}, wakeEveningGlance(){} },
});
// CEREMONY PR 3: player/queue.js and shell/start-sequence.js import
// shell/runout.js, whose real chain reaches library/view.js — stop it here.
mock.module(new URL('../../src/shell/runout.js', import.meta.url).href, {
  namedExports: { endOfQueue(){}, maybeSideFlip(){ return false; }, cancelRunout(){}, interruptRunout(){ return false; }, clearToRest(){}, performPendingFlip(){ return false; }, stopAtRecordEndCeremony(){} },
});
mock.module(new URL('../../src/shell/put-away.js', import.meta.url).href, {
  namedExports: {
    shouldPutAway(){ return false; }, putAwayInstant(){}, runPutAwaySequence: async () => {},
    clearSpinDown(){},
  },
});
mock.module(new URL('../../src/shell/mini-player.js', import.meta.url).href, {
  namedExports: { renderMiniPlayer(){} },
});
mock.module(new URL('../../src/shell/routes.js', import.meta.url).href, {
  namedExports: { showRoute(){} },
});
// Since step 7a, import.js's own queueSave import is real (from
// storage/meta.js) instead of main.js — mocked directly here, same "stop
// the chain at the door" reasoning as the rest of this file.
mock.module(new URL('../../src/storage/meta.js', import.meta.url).href, {
  namedExports: { queueSave(){}, touchBackupField(){} },
});
// import.js's own persistSealedAlbums import, and queue.js's (via
// history/sessions.js) applyDiscVariant/restoreThumbs imports, are real
// ones from library/sealed.js/record-art/looks.js/library/thumbs.js now
// (step 6b) — mocked on their own modules so none of their further real
// chains (sealed.js's/thumbs.js's own circular main.js imports, thumbs.js
// reaching library/edit.js) have to load. pruneThumbs is import.js's own
// direct import since step 02 (via its real deleteTracks/delete.js import,
// which forgetLibrary() calls it from) — mocked here too, for the same
// reason.
mock.module(new URL('../../src/library/sealed.js', import.meta.url).href, {
  namedExports: { persistSealedAlbums(){} },
});
mock.module(new URL('../../src/record-art/looks.js', import.meta.url).href, {
  namedExports: { applyDiscVariant(){} },
});
mock.module(new URL('../../src/library/thumbs.js', import.meta.url).href, {
  namedExports: { async updateAlbumSplits(){}, restoreThumbs: async () => {}, pruneThumbs: async () => {}, persistable(rec){ return rec; },
    healAnalysis: async () => {}, persistAlbumLookPref: async () => {} },
});
mock.module(new URL('../../src/player/transport.js', import.meta.url).href, {
  namedExports: { load(){}, play(){}, pause(){}, pauseAndRest(){}, seek(){}, stop(){}, sideLetterFor(){ return ''; }, cancelPendingGapless(){} },
});
mock.module(new URL('../../src/player/clock.js', import.meta.url).href, {
  namedExports: { drawTime(){}, updateFocusStatusLine(){} },
});
mock.module(new URL('../../src/player/sleep-timer.js', import.meta.url).href, {
  namedExports: { sleepStopPlayback(){}, stopSleepState(){} },
});
mock.module(new URL('../../src/audio/engine.js', import.meta.url).href, {
  namedExports: { ensureContext: async () => {}, applyCharacter(){}, applyWobbleRate(){}, applyLoudnessNorm(){}, routeSource(){}, decodeAudioFile: async () => {} },
});
mock.module(new URL('../../src/ui/path-note.js', import.meta.url).href, {
  namedExports: { setPathNote(){}, setRecordNote(){} },
});
// BD10 (docs/38_BEFORE_THE_DOMAIN.md): import.js's own new
// setAlbumBackCoverImage/albumBackCoverIsUnset import, mocked directly on
// its own module rather than chasing its real chain (storage/repo.js's
// artwork store, sync/backup.js's upload/claim calls, and ui/wordmark.js's
// data/wordmark.svg?raw asset import node:test can't resolve) -- same
// "stop the chain at the door" reasoning as the rest of this file. The
// real module is covered by tests/unit/gatefold-back-cover.test.js.
mock.module(new URL('../../src/gatefold/back-cover.js', import.meta.url).href, {
  namedExports: { albumBackCoverIsUnset: async () => true, setAlbumBackCoverImage: async () => {}, clearAlbumBackCoverImage: async () => {} },
});

const { findDuplicateTrack, DUP_DURATION_TOLERANCE_SEC, shouldSealOnImport } = await import('../../src/library/import.js');
const { S } = await import('../../src/state.js');

// -- byte-fixture builders -----------------------------------------------
// These build the smallest real-shaped files the parsers need. No real
// music files are committed; everything here is synthesized.

function concatBytes(chunks){
  const total = chunks.reduce((n,c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for(const c of chunks){ out.set(c, off); off += c.length; }
  return out;
}
function u32beBytes(n){ return new Uint8Array([(n>>>24)&0xFF, (n>>>16)&0xFF, (n>>>8)&0xFF, n&0xFF]); }
function u24beBytes(n){ return new Uint8Array([(n>>>16)&0xFF, (n>>>8)&0xFF, n&0xFF]); }
function synchBytes(n){
  return new Uint8Array([(n>>>21)&0x7F, (n>>>14)&0x7F, (n>>>7)&0x7F, n&0x7F]);
}
function asciiBytes(s){ return new TextEncoder().encode(s); }
function u32leBytes(n){ return new Uint8Array([n&0xFF, (n>>>8)&0xFF, (n>>>16)&0xFF, (n>>>24)&0xFF]); }

// -- ID3v2.3 tag builder --
function id3Frame(id, encoding, text){
  const textBytes = encoding === 1
    ? concatBytes([new Uint8Array([0xFF,0xFE]), new Uint8Array(new Uint16Array([...text].map(c=>c.charCodeAt(0))).buffer)])
    : asciiBytes(text);
  const payload = concatBytes([new Uint8Array([encoding]), textBytes]);
  return concatBytes([asciiBytes(id), u32beBytes(payload.length), new Uint8Array([0,0]), payload]);
}
function txxxFrame(description, value, encoding=0){
  const descBytes = encoding === 1
    ? concatBytes([new Uint8Array([0xFF,0xFE]), new Uint8Array(new Uint16Array([...description].map(c=>c.charCodeAt(0))).buffer), new Uint8Array([0,0])])
    : concatBytes([asciiBytes(description), new Uint8Array([0])]);
  const valueBytes = encoding === 1
    ? concatBytes([new Uint8Array([0xFF,0xFE]), new Uint8Array(new Uint16Array([...value].map(c=>c.charCodeAt(0))).buffer)])
    : asciiBytes(value);
  const payload = concatBytes([new Uint8Array([encoding]), descBytes, valueBytes]);
  return concatBytes([asciiBytes('TXXX'), u32beBytes(payload.length), new Uint8Array([0,0]), payload]);
}
function apicFrame(mime, data, {encoding=0, description=''}={}){
  // the description's own null terminator width depends on `encoding` —
  // 1 byte for Latin-1/UTF-8 (0/3), 2 bytes for UTF-16 (1/2)
  const descBytes = encoding === 1
    ? concatBytes([new Uint8Array([0xFF,0xFE]), new Uint8Array(new Uint16Array([...description].map(c=>c.charCodeAt(0))).buffer), new Uint8Array([0,0])])
    : concatBytes([asciiBytes(description), new Uint8Array([0])]);
  const payload = concatBytes([
    new Uint8Array([encoding]),   // text encoding
    asciiBytes(mime), new Uint8Array([0]),  // mime + null (always Latin-1, per spec)
    new Uint8Array([3]),          // picture type (3 = front cover)
    descBytes,
    data,
  ]);
  return concatBytes([asciiBytes('APIC'), u32beBytes(payload.length), new Uint8Array([0,0]), payload]);
}
function buildID3File(frames){
  const body = concatBytes(frames);
  const header = concatBytes([asciiBytes('ID3'), new Uint8Array([3,0,0]), synchBytes(body.length)]);
  return concatBytes([header, body]).buffer;
}

// -- FLAC builder --
function flacBlockHeader(type, last, length){
  return concatBytes([new Uint8Array([(last?0x80:0)|type]), u24beBytes(length)]);
}
function streamInfoPayload({rate, ch, bits}){
  // bytes 0-9: min/max blocksize + min/max framesize (unused here, zeroed)
  const head = new Uint8Array(10);
  // bytes 10-13: 20-bit rate, 3-bit (ch-1), 5-bit (bits-1), top nibble of total_samples
  const b0 = (rate >> 12) & 0xFF;
  const b1 = (rate >> 4) & 0xFF;
  const chMinus1 = ch - 1, bitsMinus1 = bits - 1;
  const b2 = ((rate & 0x0F) << 4) | ((chMinus1 & 0x07) << 1) | ((bitsMinus1 >> 4) & 0x01);
  const b3 = (bitsMinus1 & 0x0F) << 4; // remaining bits_per_sample nibble + top of total_samples (zeroed)
  const tail = new Uint8Array(20); // rest of total_samples (36 bits) + 16-byte MD5, zeroed
  return concatBytes([head, new Uint8Array([b0,b1,b2,b3]), tail]); // 10 + 4 + 20 = 34 bytes
}
function vorbisCommentPayload(comments){
  const vendor = asciiBytes('test');
  const parts = [u32leBytes(vendor.length), vendor, u32leBytes(comments.length)];
  for(const c of comments){
    const bytes = asciiBytes(c);
    parts.push(u32leBytes(bytes.length), bytes);
  }
  return concatBytes(parts);
}
function flacPicturePayload(mime, data){
  const mimeBytes = asciiBytes(mime);
  return concatBytes([
    u32beBytes(3),                 // picture type (3 = front cover)
    u32beBytes(mimeBytes.length), mimeBytes,
    u32beBytes(0),                 // description length (empty)
    u32beBytes(0), u32beBytes(0), u32beBytes(0), u32beBytes(0), // width, height, depth, colours
    u32beBytes(data.length), data,
  ]);
}
function buildFlacFile({rate=44100, ch=2, bits=16, comments=[], picture=null}){
  const blocks = [];
  const streamInfo = streamInfoPayload({rate, ch, bits});
  const haveVorbis = true;
  const haveTrailingBlocks = haveVorbis || picture;
  blocks.push(flacBlockHeader(0, !haveTrailingBlocks, streamInfo.length), streamInfo);
  const vorbis = vorbisCommentPayload(comments);
  blocks.push(flacBlockHeader(4, !picture, vorbis.length), vorbis);
  if(picture){
    const pic = flacPicturePayload(picture.mime, picture.data);
    blocks.push(flacBlockHeader(6, true, pic.length), pic);
  }
  return concatBytes([asciiBytes('fLaC'), ...blocks]).buffer;
}

// -- tests: ID3v2 ----------------------------------------------------------

test('ID3v2: title/artist/album/track parse correctly', () => {
  const buf = buildID3File([
    id3Frame('TIT2', 0, 'Test Title'),
    id3Frame('TPE1', 0, 'Test Artist'),
    id3Frame('TALB', 0, 'Test Album'),
    id3Frame('TRCK', 0, '7'),
  ]);
  const tags = readTags(buf, 'fallback.mp3');
  assert.equal(tags.title, 'Test Title');
  assert.equal(tags.artist, 'Test Artist');
  assert.equal(tags.album, 'Test Album');
  assert.equal(tags.track, 7);
});

test('ID3v2: a UTF-16 text frame decodes correctly', () => {
  const buf = buildID3File([
    id3Frame('TIT2', 1, 'Café Title'),
    id3Frame('TPE1', 0, 'Artist'),
  ]);
  const tags = readTags(buf, 'fallback.mp3');
  assert.equal(tags.title, 'Café Title');
});

test('ID3v2: missing title falls back to the filename, missing artist/album to Unknown', () => {
  const buf = buildID3File([id3Frame('TRCK', 0, '1')]);
  const tags = readTags(buf, 'My Song.mp3');
  assert.equal(tags.title, 'My Song');
  assert.equal(tags.artist, 'Unknown Artist');
  assert.equal(tags.album, 'Unknown Album');
});

// -- tests: FLAC ------------------------------------------------------------

test('FLAC: VORBIS_COMMENT tags parse correctly', () => {
  const buf = buildFlacFile({
    comments: ['TITLE=Flac Title', 'ARTIST=Flac Artist', 'ALBUM=Flac Album', 'TRACKNUMBER=3', 'DISCNUMBER=1'],
  });
  const tags = readTags(buf, 'fallback.flac');
  assert.equal(tags.title, 'Flac Title');
  assert.equal(tags.artist, 'Flac Artist');
  assert.equal(tags.album, 'Flac Album');
  assert.equal(tags.track, 3);
  assert.equal(tags.disc, 1);
});

test('FLAC: STREAMINFO gives the right sample rate, channels and bit depth', () => {
  const buf = buildFlacFile({rate: 96000, ch: 2, bits: 24, comments: ['TITLE=Hi-res']});
  const meta = readHeader(buf);
  assert.equal(meta.codec, 'FLAC');
  assert.equal(meta.lossless, true);
  assert.equal(meta.rate, 96000);
  assert.equal(meta.ch, 2);
  assert.equal(meta.bits, 24);
});

test('FLAC: a different rate/bit-depth combination still parses correctly (CD quality)', () => {
  const buf = buildFlacFile({rate: 44100, ch: 2, bits: 16, comments: []});
  const meta = readHeader(buf);
  assert.equal(meta.rate, 44100);
  assert.equal(meta.bits, 16);
});

// -- tests: ReplayGain (AU5, docs/16_AUDIO.md §4) ---------------------------
// FLAC (Vorbis comment) and ID3 (TXXX) round trips -- MP4 freeform atoms
// have no existing fixture builder in this file at all (not even for
// title/artist), so building one from scratch for just this one field is
// out of scope here; mp4Details()'s own real parsing of REPLAYGAIN_*
// freeform atoms is covered by code review and the device checklist,
// same as every other MP4-specific path this file doesn't fixture-test.

test('FLAC: REPLAYGAIN_* Vorbis comments parse into details.replayGain', () => {
  const buf = buildFlacFile({
    comments: ['REPLAYGAIN_TRACK_GAIN=-3.20 dB', 'REPLAYGAIN_TRACK_PEAK=0.987654', 'REPLAYGAIN_ALBUM_GAIN=-4.50 dB', 'REPLAYGAIN_ALBUM_PEAK=0.998765'],
  });
  const details = readDetails(buf);
  assert.equal(details.replayGain.trackGain, -3.2);
  assert.equal(details.replayGain.trackPeak, 0.987654);
  assert.equal(details.replayGain.albumGain, -4.5);
  assert.equal(details.replayGain.albumPeak, 0.998765);
});

test('FLAC: no ReplayGain comments at all leaves every field null', () => {
  const buf = buildFlacFile({comments: ['TITLE=No Gain Tags']});
  const details = readDetails(buf);
  assert.equal(details.replayGain.trackGain, null);
  assert.equal(details.replayGain.trackPeak, null);
  assert.equal(details.replayGain.albumGain, null);
  assert.equal(details.replayGain.albumPeak, null);
});

// PS2 (docs/59_PRESSINGS_250.md): the full release date, for the signs
test('FLAC: a full DATE gives releaseDate; a year alone gives the year and no date', () => {
  let d = readDetails(buildFlacFile({comments: ['DATE=1977-10-28']}));
  assert.equal(d.year, 1977);
  assert.equal(d.releaseDate, '1977-10-28');
  d = readDetails(buildFlacFile({comments: ['DATE=1977']}));
  assert.equal(d.year, 1977);
  assert.equal(d.releaseDate, '');
});

test('ID3v2: TDRC with a full date gives releaseDate; TYER plus TDAT (v2.3) does too', () => {
  let d = readDetails(buildID3File([id3Frame('TDRC', 0, '2019-05-24')]));
  assert.equal(d.year, 2019);
  assert.equal(d.releaseDate, '2019-05-24');
  d = readDetails(buildID3File([id3Frame('TYER', 0, '1984'), id3Frame('TDAT', 0, '0306')]));
  assert.equal(d.year, 1984);
  assert.equal(d.releaseDate, '1984-06-03');
  d = readDetails(buildID3File([id3Frame('TYER', 0, '1984')]));
  assert.equal(d.releaseDate, '');
});

test('ID3v2: REPLAYGAIN_* TXXX frames parse into details.replayGain', () => {
  const buf = buildID3File([
    txxxFrame('REPLAYGAIN_TRACK_GAIN', '-6.00 dB'),
    txxxFrame('REPLAYGAIN_TRACK_PEAK', '0.5'),
    txxxFrame('replaygain_album_gain', '+1.25 dB'),
    txxxFrame('REPLAYGAIN_ALBUM_PEAK', '1.0'),
  ]);
  const details = readDetails(buf);
  assert.equal(details.replayGain.trackGain, -6.0);
  assert.equal(details.replayGain.trackPeak, 0.5);
  assert.equal(details.replayGain.albumGain, 1.25);
  assert.equal(details.replayGain.albumPeak, 1.0);
});

test('ID3v2: a garbage or negative peak value is rejected (peak can never be negative)', () => {
  const buf = buildID3File([
    txxxFrame('REPLAYGAIN_TRACK_GAIN', 'not a number'),
    txxxFrame('REPLAYGAIN_TRACK_PEAK', '-0.5'),
  ]);
  const details = readDetails(buf);
  assert.equal(details.replayGain.trackGain, null);
  assert.equal(details.replayGain.trackPeak, null);
});

// -- tests: artwork ----------------------------------------------------------

test('FLAC PICTURE block returns artwork; a file with none returns null', async () => {
  const data = new Uint8Array([1,2,3,4,5]);
  const withArt = buildFlacFile({comments: [], picture: {mime: 'image/jpeg', data}});
  const blob = findArtworkBlob(withArt);
  assert.ok(blob instanceof Blob);
  assert.equal(blob.type, 'image/jpeg');
  assert.equal(blob.size, data.length);

  const withoutArt = buildFlacFile({comments: []});
  assert.equal(findArtworkBlob(withoutArt), null);
});

test('ID3 APIC frame returns artwork; a file with none returns null', async () => {
  const data = new Uint8Array([9,8,7,6]);
  const withArt = buildID3File([id3Frame('TIT2', 0, 'Art Test'), apicFrame('image/png', data)]);
  const blob = findArtworkBlob(withArt);
  assert.ok(blob instanceof Blob);
  assert.equal(blob.type, 'image/png');
  assert.equal(blob.size, data.length);

  const withoutArt = buildID3File([id3Frame('TIT2', 0, 'No Art')]);
  assert.equal(findArtworkBlob(withoutArt), null);
});

test('ID3 APIC frame with a UTF-16 description (empty or not) still returns intact artwork', async () => {
  // regression: a UTF-16 description ends in a 2-byte null, not 1 — reading
  // only a single zero byte shifted every byte of the picture data by one
  const data = new Uint8Array([9,8,7,6,5,4,3,2,1]);
  const emptyDesc = buildID3File([apicFrame('image/png', data, {encoding: 1, description: ''})]);
  let blob = findArtworkBlob(emptyDesc);
  assert.ok(blob instanceof Blob);
  assert.equal(blob.size, data.length);
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), data);

  const realDesc = buildID3File([apicFrame('image/jpeg', data, {encoding: 1, description: 'Cover'})]);
  blob = findArtworkBlob(realDesc);
  assert.ok(blob instanceof Blob);
  assert.equal(blob.size, data.length);
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), data);
});

// -- tests: never throw on bad input ----------------------------------------

test('truncated or garbage bytes never throw, and return the empty/default result', () => {
  const garbage = new Uint8Array([1,2,3,4,5,6,7,8]).buffer;
  assert.doesNotThrow(() => readHeader(garbage));
  assert.doesNotThrow(() => readTags(garbage, 'whatever.bin'));
  assert.doesNotThrow(() => readDetails(garbage));
  assert.doesNotThrow(() => findArtworkBlob(garbage));

  const tags = readTags(garbage, 'whatever.bin');
  assert.equal(tags.title, 'whatever');
  assert.equal(tags.artist, 'Unknown Artist');
  assert.equal(tags.album, 'Unknown Album');
  assert.deepEqual(readDetails(garbage), readDetails(new ArrayBuffer(0)));
  assert.equal(findArtworkBlob(garbage), null);

  const empty = new ArrayBuffer(0);
  assert.doesNotThrow(() => readHeader(empty));
  assert.doesNotThrow(() => readTags(empty, 'x'));
  assert.doesNotThrow(() => readDetails(empty));
  assert.doesNotThrow(() => findArtworkBlob(empty));

  // a truncated FLAC file (claims fLaC magic, but no actual STREAMINFO body)
  const truncatedFlac = concatBytes([asciiBytes('fLaC'), new Uint8Array([0,0,0,34])]).buffer;
  assert.doesNotThrow(() => readHeader(truncatedFlac));
  assert.doesNotThrow(() => readTags(truncatedFlac, 'x.flac'));
  assert.doesNotThrow(() => readDetails(truncatedFlac));
  assert.doesNotThrow(() => findArtworkBlob(truncatedFlac));
});

// LI7 (docs/35_LEAD_IN.md): readHeader() walks RIFF/WAVE chunks with a raw
// DataView, which throws a RangeError (unlike every other reader here,
// which uses plain byte indexing or the bounds-checked u32be()/txt()
// helpers) when a file is cut off partway through the 'fmt ' chunk's own
// body -- a real truncated-download/truncated-export shape, not only
// garbage bytes. readHeader() itself has no try/catch at all, so this
// reached callers uncaught.
test('a WAV file truncated partway through its "fmt " chunk never throws', () => {
  const b = new Uint8Array(21);
  const view = new DataView(b.buffer);
  b.set(asciiBytes('RIFF'), 0);
  view.setUint32(4, 100, true);
  b.set(asciiBytes('WAVE'), 8);
  b.set(asciiBytes('fmt '), 12);
  view.setUint32(16, 16, true);   // declares a 16-byte fmt body, but the buffer ends at byte 21
  assert.doesNotThrow(() => readHeader(b.buffer));
  // BD3 (docs/38_BEFORE_THE_DOMAIN.md): readHeader() now also looks for the
  // 'data' chunk's size to compute an exact durationSec -- absent here (no
  // 'data' chunk reached before the truncated buffer runs out), so it's null,
  // same as any other WAV whose duration couldn't be determined from headers.
  assert.deepEqual(readHeader(b.buffer), {codec: 'WAV', lossless: true, durationSec: null});
});

// -- tests: duplicate detection ----------------------------------------------

test('findDuplicateTrack matches within the duration tolerance and not outside it', () => {
  S.tracks = [
    { id: 'existing', duration: 180, tags: {title:'Song', artist:'Artist', album:'Album'} },
  ];
  const sameTags = {title:'Song', artist:'Artist', album:'Album'};
  assert.ok(findDuplicateTrack(sameTags, 180 + DUP_DURATION_TOLERANCE_SEC));
  assert.ok(findDuplicateTrack(sameTags, 180 - DUP_DURATION_TOLERANCE_SEC));
  assert.equal(findDuplicateTrack(sameTags, 180 + DUP_DURATION_TOLERANCE_SEC + 0.5), undefined);
  assert.equal(findDuplicateTrack({title:'Different', artist:'Artist', album:'Album'}, 180), undefined);
});

// -- tests: RF7 point 3 — no seals on first import --------------------------

test('shouldSealOnImport: a first-run library (isFirstImport) seals nothing', () => {
  assert.equal(shouldSealOnImport('Some Album', 'aid', true, new Set()), false);
  // even an album already seen earlier in this same first batch
  assert.equal(shouldSealOnImport('Some Album', 'aid', true, new Set(['aid'])), false);
});

test('shouldSealOnImport: a later import seals a genuinely new album, once', () => {
  const existingAlbumIds = new Set(['old-album']);
  assert.equal(shouldSealOnImport('New Album', 'new-album', false, existingAlbumIds), true);
  // a second file from the same new album, same batch, isn't sealed twice —
  // the caller is expected to add the id after the first true (as addFiles() does)
  existingAlbumIds.add('new-album');
  assert.equal(shouldSealOnImport('New Album', 'new-album', false, existingAlbumIds), false);
  // an album already in the library before this batch is never (re-)sealed
  assert.equal(shouldSealOnImport('Old Album', 'old-album', false, existingAlbumIds), false);
});

test('shouldSealOnImport: loose tracks (Unknown Album) are never sealed', () => {
  assert.equal(shouldSealOnImport('Unknown Album', 'unknown-album', false, new Set()), false);
});

// -- LI7 (docs/35_LEAD_IN.md): tag parsers survive bad files -----------------
// A truncation sweep over one real-shaped fixture per format: cut at every
// byte offset, plus a few oversized-declared-length/zero-length-frame
// variants, through all four public entry points. Asserts nothing throws
// and nothing hangs (a generous per-call time bound -- every reader here
// is a synchronous byte walk, so a real infinite loop shows up as one slow
// call, not a hang of the whole suite).

// -- WAV builder --
function wavChunk(id, payload){
  const padded = payload.length % 2 ? concatBytes([payload, new Uint8Array([0])]) : payload;
  return concatBytes([asciiBytes(id), u32leBytes(payload.length), padded]);
}
function wavListInfoChunk(fields){
  const subs = Object.entries(fields).map(([id, val]) => {
    const bytes = concatBytes([asciiBytes(val), new Uint8Array([0])]);
    return wavChunk(id, bytes);
  });
  return wavChunk('LIST', concatBytes([asciiBytes('INFO'), ...subs]));
}
function buildWavFile({rate=44100, ch=2, bits=16, info={}}={}){
  const fmtPayload = concatBytes([
    new Uint8Array([1,0]), new Uint8Array([ch,0]),       // format tag (PCM), channels
    u32leBytes(rate), u32leBytes(rate * ch * (bits/8)),   // sample rate, byte rate
    new Uint8Array([ch*(bits/8),0]), new Uint8Array([bits,0]),  // block align, bits/sample
  ]);
  const chunks = [wavChunk('fmt ', fmtPayload)];
  if(Object.keys(info).length) chunks.push(wavListInfoChunk(info));
  const body = concatBytes([asciiBytes('WAVE'), ...chunks]);
  return concatBytes([asciiBytes('RIFF'), u32leBytes(body.length), body]).buffer;
}

// -- MP4 builder --
// Every MP4 reader in this directory (mp4Info/mp4RawAtoms/mp4Cover) scans
// for its own raw byte signature rather than walking a real box tree (only
// mp4GaplessInfo/mp4FreeformAtoms, not exercised by readTags/readHeader/
// findArtworkBlob, need a real moov>udta>meta>ilst structure) — so a
// fixture only needs those literal byte patterns in the right relative
// order, not a fully valid box tree.
function mp4DataAtom(code, payload, flags=0){
  const dataBoxSize = 16 + payload.length;
  const dataBox = concatBytes([u32beBytes(dataBoxSize), asciiBytes('data'), u32beBytes(flags), new Uint8Array(4), payload]);
  return concatBytes([u32beBytes(8 + dataBoxSize), asciiBytes(code), dataBox]);
}
function buildMp4File({title='MP4 Title', cover=null}={}){
  const ftyp = concatBytes([u32beBytes(16), asciiBytes('ftyp'), asciiBytes('M4A '), new Uint8Array(4)]);
  const marker = asciiBytes('mp4a');
  const ilstItems = [mp4DataAtom('\xA9nam', asciiBytes(title), 1)];
  const ilst = concatBytes([u32beBytes(8 + ilstItems.reduce((n,c)=>n+c.length,0)), asciiBytes('ilst'), ...ilstItems]);
  const parts = [ftyp, marker, ilst];
  if(cover){
    const dataSize = 16 + cover.data.length;
    parts.push(concatBytes([asciiBytes('covr'), u32beBytes(dataSize), asciiBytes('data'), u32beBytes(cover.kind === 'png' ? 14 : 13), new Uint8Array(4), cover.data]));
  }
  return concatBytes(parts).buffer;
}

function sweepTruncations(buf, label){
  const full = new Uint8Array(buf);
  for(let cut = 0; cut <= full.length; cut++){
    const truncated = full.slice(0, cut).buffer;
    for(const [name, fn] of [['readHeader', readHeader], ['readTags', (b) => readTags(b, 'x')], ['readDetails', readDetails], ['findArtworkBlob', findArtworkBlob]]){
      const started = Date.now();
      let threw = null;
      try{ fn(truncated); }catch(e){ threw = e; }
      const elapsedMs = Date.now() - started;
      assert.equal(threw, null, `${label} truncated to ${cut} bytes: ${name}() threw ${threw && threw.message}`);
      assert.ok(elapsedMs < 500, `${label} truncated to ${cut} bytes: ${name}() took ${elapsedMs}ms`);
    }
  }
}

test('LI7: every byte-offset truncation of a FLAC fixture (with picture) never throws or hangs', () => {
  const buf = buildFlacFile({
    comments: ['TITLE=Flac Title', 'ARTIST=Flac Artist', 'REPLAYGAIN_TRACK_GAIN=-3.00 dB'],
    picture: {mime: 'image/jpeg', data: new Uint8Array([1,2,3,4,5,6,7,8])},
  });
  sweepTruncations(buf, 'FLAC');
});

test('LI7: every byte-offset truncation of an ID3/MP3 fixture (with APIC) never throws or hangs', () => {
  const buf = buildID3File([
    id3Frame('TIT2', 0, 'Test Title'),
    id3Frame('TPE1', 1, 'Café Artist'),
    txxxFrame('REPLAYGAIN_TRACK_GAIN', '-3.00 dB'),
    apicFrame('image/jpeg', new Uint8Array([1,2,3,4,5,6,7,8])),
  ]);
  sweepTruncations(buf, 'ID3');
});

test('LI7: every byte-offset truncation of a WAV fixture (with LIST/INFO) never throws or hangs', () => {
  const buf = buildWavFile({info: {INAM: 'Wav Title', IART: 'Wav Artist', IGNR: 'Rock'}});
  sweepTruncations(buf, 'WAV');
});

// -- AIFF: chunks, with the ID3 one at the end, after the sound --
const aiffChunk = (id, payload, pad = true) => concatBytes([asciiBytes(id), u32beBytes(payload.length), payload,
  new Uint8Array(pad && payload.length % 2 ? 1 : 0)]);
function buildAiffFile({ frames = [], sound = new Uint8Array(4000), id = 'ID3 ', pad = true, type = 'AIFF' } = {}){
  const comm = new Uint8Array(18);
  comm[1] = 2; comm[7] = 16;   // 2 channels, 16 bits
  const chunks = [aiffChunk('COMM', comm), aiffChunk('SSND', sound, pad)];
  if(frames.length) chunks.push(aiffChunk(id, new Uint8Array(buildID3File(frames))));
  const body = concatBytes([asciiBytes(type), ...chunks]);
  return concatBytes([asciiBytes('FORM'), u32beBytes(body.length), body]).buffer;
}
const AIFF_FRAMES = [id3Frame('TIT2', 0, 'Salt'), id3Frame('TPE1', 0, 'Nala'), id3Frame('TALB', 0, 'Tide'), id3Frame('TRCK', 0, '3/9'),
  id3Frame('TYER', 0, '2024'), id3Frame('TCON', 0, 'Ambient'), apicFrame('image/jpeg', new Uint8Array([9,8,7,6]))];
const AIFF_TAGS = { title: 'Salt', artist: 'Nala', album: 'Tide', albumArtist: 'Nala', track: 3, disc: 0 };

test('AIFF: names, details and cover are read from the end of the file, however long the sound is', async () => {
  for(const [name, sound] of [['short', 4000], ['past the first 4 MB', 5000000]]){
    const buf = buildAiffFile({ frames: AIFF_FRAMES, sound: new Uint8Array(sound) });
    assert.deepEqual(readTags(buf, 'x.aiff'), AIFF_TAGS, name);
    const d = readDetails(buf);
    assert.deepEqual([d.year, d.genre], [2024, 'Ambient'], name);
    assert.deepEqual([...new Uint8Array(await findArtworkBlob(buf).arrayBuffer())], [9,8,7,6], name);
  }
});

test('AIFF: the letters "ID3" inside the sound are not the tags', () => {
  const sound = new Uint8Array(4000);
  sound.set(new Uint8Array(buildID3File([id3Frame('TIT2', 0, 'Noise')])), 100);
  assert.deepEqual(readTags(buildAiffFile({ frames: AIFF_FRAMES, sound }), 'x.aiff'), AIFF_TAGS);
  assert.equal(readTags(buildAiffFile({ sound }), 'x.aiff').title, 'x');
});

test('AIFF: a lower-case chunk name, AIFC, and an odd length with or without its spare byte', () => {
  const odd = new Uint8Array(4001);
  for(const o of [{ id: 'id3 ' }, { type: 'AIFC' }, { sound: odd }, { sound: odd, pad: false }]){
    assert.deepEqual(readTags(buildAiffFile({ frames: AIFF_FRAMES, ...o }), 'x.aif'), AIFF_TAGS, Object.keys(o).join());
  }
});

test('AIFF: with no tags it is named by its file, as before', () => {
  for(const name of ['Salt.aif', 'Salt.aiff']) assert.deepEqual(readTags(buildAiffFile(), name),
    { title: 'Salt', artist: 'Unknown Artist', album: 'Unknown Album', albumArtist: 'Unknown Artist', track: 0, disc: 0 });
  assert.equal(findArtworkBlob(buildAiffFile()), null);
});

test('every byte-offset truncation of an AIFF fixture never throws or hangs', () => {
  sweepTruncations(buildAiffFile({ frames: AIFF_FRAMES, sound: new Uint8Array(60) }), 'AIFF');
});

test('LI7: every byte-offset truncation of an MP4 fixture (with covr) never throws or hangs', () => {
  const buf = buildMp4File({title: 'MP4 Title', cover: {kind: 'jpeg', data: new Uint8Array([1,2,3,4,5,6,7,8])}});
  sweepTruncations(buf, 'MP4');
});

// -- oversized declared lengths / zero-length frames -------------------------

test('LI7: an ID3 frame declaring a size larger than the file never throws', () => {
  const huge = concatBytes([asciiBytes('TIT2'), u32beBytes(0xFFFFFF), new Uint8Array([0,0]), asciiBytes('x')]);
  const buf = buildID3File([huge]);
  for(const fn of [readHeader, (b)=>readTags(b,'x'), readDetails, findArtworkBlob]) assert.doesNotThrow(() => fn(buf));
});

test('LI7: an ID3 frame with a zero-length body never throws', () => {
  const zero = concatBytes([asciiBytes('TIT2'), u32beBytes(0), new Uint8Array([0,0])]);
  const buf = buildID3File([zero]);
  for(const fn of [readHeader, (b)=>readTags(b,'x'), readDetails, findArtworkBlob]) assert.doesNotThrow(() => fn(buf));
});

test('LI7: a FLAC metadata block declaring a length larger than the file never throws', () => {
  const buf = concatBytes([asciiBytes('fLaC'), flacBlockHeader(4, true, 0xFFFFFF), asciiBytes('short')]).buffer;
  for(const fn of [readHeader, (b)=>readTags(b,'x'), readDetails, findArtworkBlob]) assert.doesNotThrow(() => fn(buf));
});

test('LI7: a FLAC metadata block with a zero declared length never throws or hangs', () => {
  const buf = concatBytes([asciiBytes('fLaC'), flacBlockHeader(4, true, 0), asciiBytes('trailing garbage')]).buffer;
  for(const fn of [readHeader, (b)=>readTags(b,'x'), readDetails, findArtworkBlob]) assert.doesNotThrow(() => fn(buf));
});

test('LI7: a WAV fmt chunk declaring a size larger than the file never throws', () => {
  const b = new Uint8Array(40);
  const view = new DataView(b.buffer);
  b.set(asciiBytes('RIFF'), 0); view.setUint32(4, 1000, true);
  b.set(asciiBytes('WAVE'), 8); b.set(asciiBytes('fmt '), 12);
  view.setUint32(16, 0xFFFFFF, true);   // declared fmt size far larger than the real buffer
  const buf = b.buffer;
  for(const fn of [readHeader, (b2)=>readTags(b2,'x'), readDetails, findArtworkBlob]) assert.doesNotThrow(() => fn(buf));
});

test('LI7: an MP4 ilst item declaring a data-box size larger than the file never throws', () => {
  const ftyp = concatBytes([u32beBytes(16), asciiBytes('ftyp'), asciiBytes('M4A '), new Uint8Array(4)]);
  const badItem = concatBytes([u32beBytes(8 + 0xFFFFFF), asciiBytes('\xA9nam'), u32beBytes(0xFFFFFF), asciiBytes('data'), new Uint8Array(8), asciiBytes('x')]);
  const ilst = concatBytes([u32beBytes(8 + badItem.length), asciiBytes('ilst'), badItem]);
  const buf = concatBytes([ftyp, asciiBytes('mp4a'), ilst]).buffer;
  for(const fn of [readHeader, (b)=>readTags(b,'x'), readDetails, findArtworkBlob]) assert.doesNotThrow(() => fn(buf));
});

// -- tests: the rest of the formats ------------------------------------------
// Each file here is laid out the way real encoders write it, sound included,
// since every one of these faults came from where a part of the file sits.
const u16be = n => new Uint8Array([(n>>>8)&0xFF, n&0xFF]);
const u16le = n => new Uint8Array([n&0xFF, (n>>>8)&0xFF]);
const NAMES = [['TIT2','Salt'],['TPE1','Nala'],['TALB','Tide'],['TRCK','3']];
const COVER = new Uint8Array(400).fill(7);
const id3Tag = (cover = true) => new Uint8Array(buildID3File([...NAMES.map(([k, v]) => id3Frame(k, 0, v)), ...(cover ? [apicFrame('image/png', COVER)] : [])]));
const assertNamed = buf => {
  const { title, artist, album, track } = readTags(buf, '03 file.xyz');
  assert.deepEqual({ title, artist, album, track }, { title: 'Salt', artist: 'Nala', album: 'Tide', track: 3 });
};
const chunk = (id, size, data) => concatBytes([asciiBytes(id), size(data.length), data, new Uint8Array(data.length & 1)]);
// The FORM/RIFF size is left at zero: the readers go by the file's own length.
function aiffFile({ rate, bits = 16, before = 0 }){
  // the rate is an 80-bit float: 15 bits of exponent, then the number itself, top bit first
  const exp = Math.floor(Math.log2(rate)), top = rate * 2 ** (31 - exp);
  const comm = concatBytes([u16be(2), u32beBytes(rate * 10), u16be(bits), u16be(16383 + exp), u32beBytes(top >>> 0), u32beBytes(0)]);
  const parts = [chunk('COMM', u32beBytes, comm), chunk('SSND', u32beBytes, new Uint8Array(before))];
  return concatBytes([asciiBytes('FORM'), u32beBytes(0), asciiBytes('AIFF'), ...parts.reverse(), chunk('ID3 ', u32beBytes, id3Tag())]).buffer;
}
function wavFile(...after){
  const fmt = concatBytes([u16le(1), u16le(2), u32leBytes(44100), u32leBytes(176400), u16le(4), u16le(16)]);
  return concatBytes([asciiBytes('RIFF'), u32leBytes(0), asciiBytes('WAVE'), chunk('fmt ', u32leBytes, fmt), chunk('data', u32leBytes, new Uint8Array(200000)), ...after]).buffer;
}
const infoList = pairs => chunk('LIST', u32leBytes, concatBytes([asciiBytes('INFO'), ...pairs.map(([k, v]) => chunk(k, u32leBytes, asciiBytes(v)))]));
const box = (type, ...kids) => { const body = concatBytes(kids); return concatBytes([u32beBytes(body.length + 8), typeof type === 'string' ? asciiBytes(type) : type, body]); };
function mp4File({ codec = 'alac', rate = 96000, bits = 24, sound = 9e6, indexLast = true }){
  const cookie = concatBytes([new Uint8Array(4), u32beBytes(4096), new Uint8Array([0, bits, 40, 10, 14, 2]), u16be(255), u32beBytes(0), u32beBytes(0), u32beBytes(rate)]);
  // the sound entry's own rate and size fields can't hold hi-res, so they say CD
  const entry = box(codec, new Uint8Array(16), u16be(2), u16be(16), new Uint8Array(4), u32beBytes(44100 * 65536 >>> 0), ...(codec === 'alac' ? [box('alac', cookie)] : [box('esds', new Uint8Array(30))]));
  const stsd = box('stsd', new Uint8Array(4), u32beBytes(1), entry);
  const data = (kind, bytes) => box('data', u32beBytes(kind), u32beBytes(0), bytes);
  const c = s => new Uint8Array([0xA9, ...asciiBytes(s)]);
  const ilst = box('ilst', box(c('nam'), data(1, asciiBytes('Salt'))), box(c('ART'), data(1, asciiBytes('Nala'))), box(c('alb'), data(1, asciiBytes('Tide'))),
    box('trkn', data(0, new Uint8Array([0,0,0,3,0,9,0,0]))), box('covr', data(14, COVER)));
  const moov = box('moov', box('trak', box('mdia', box('minf', box('stbl', stsd)))), box('udta', box('meta', new Uint8Array(4), ilst)));
  const mdat = box('mdat', new Uint8Array(sound));
  return concatBytes([box('ftyp', asciiBytes('M4A '), new Uint8Array(4)), ...(indexLast ? [mdat, moov] : [moov, mdat])]).buffer;
}
// Ogg: packets cut into 255-byte pieces, a page at a time
function oggFile(...packets){
  const pages = []; let seq = 0;
  packets.forEach((p, n) => {
    const lens = []; let left = p.length;
    while(left >= 255){ lens.push(255); left -= 255; }
    lens.push(left);
    for(let i = 0, at = 0; i < lens.length; i += 200){
      const some = lens.slice(i, i + 200), size = some.reduce((a, b) => a + b, 0);
      pages.push(asciiBytes('OggS'), new Uint8Array([0, i ? 1 : n ? 0 : 2]), new Uint8Array(8), u32leBytes(1), u32leBytes(seq++), u32leBytes(0), new Uint8Array([some.length, ...some]), p.subarray(at, at + size));
      at += size;
    }
  });
  return concatBytes([...pages, asciiBytes('OggS'), new Uint8Array(200)]).buffer;
}
const COMMENTS = ['TITLE=Salt', 'ARTIST=Nala', 'ALBUM=Tide', 'TRACKNUMBER=3'];
const longPicture = 'METADATA_BLOCK_PICTURE=' + Buffer.from(flacPicturePayload('image/png', new Uint8Array(70000).fill(9))).toString('base64');
const vorbisFile = () => oggFile(concatBytes([new Uint8Array([1]), asciiBytes('vorbis'), u32leBytes(0), new Uint8Array([2]), u32leBytes(48000), new Uint8Array(14)]),
  concatBytes([new Uint8Array([3]), asciiBytes('vorbis'), vorbisCommentPayload([...COMMENTS, longPicture])]));
const opusFile = () => oggFile(concatBytes([asciiBytes('OpusHead'), new Uint8Array([1, 2]), u16le(312), u32leBytes(44100), new Uint8Array(3)]),
  concatBytes([asciiBytes('OpusTags'), vorbisCommentPayload(COMMENTS)]));

test('AIFF: the sample rate and length are read, from CD to 192 kHz, wherever the parts sit', () => {
  for(const [rate, bits] of [[44100, 16], [48000, 24], [96000, 24], [192000, 24], [8000, 8]]){
    const buf = aiffFile({ rate, bits, before: 300000 }), h = readHeader(buf);
    assert.deepEqual([h.codec, h.rate, h.bits, h.ch, h.lossless, h.durationSec], ['AIFF', rate, bits, 2, true, 10]);
    assertNamed(buf);
    assert.equal(findArtworkBlob(buf).size, 400);
  }
});

test('WAV: names and cover after the sound are found, as an INFO list or an ID3 chunk', () => {
  const info = [['INAM', 'Salt'], ['IART', 'Nala'], ['IPRD', 'Tide'], ['ITRK', '3']];
  assertNamed(wavFile(infoList(info)));
  const id3 = wavFile(chunk('id3 ', u32leBytes, id3Tag()));
  assertNamed(id3);
  assert.equal(findArtworkBlob(id3).size, 400);
  assertNamed(wavFile(infoList([['INAM', 'Cut short']]), chunk('ID3 ', u32leBytes, id3Tag())));
  assert.deepEqual([readHeader(id3).codec, readHeader(id3).rate, readHeader(id3).bits], ['WAV', 44100, 16]);
  assert.equal(findArtworkBlob(wavFile()), null);
});

test('M4A: ALAC and AAC read the same with the index before the sound or after 9 MB of it', () => {
  for(const indexLast of [true, false]){
    const alac = mp4File({ indexLast }), h = readHeader(alac);
    assert.deepEqual([h.codec, h.rate, h.bits, h.ch, h.lossless], ['ALAC', 96000, 24, 2, true]);
    assertNamed(alac);
    assert.equal(findArtworkBlob(alac).size, 400);
    const aac = mp4File({ codec: 'mp4a', indexLast });
    assert.deepEqual([readHeader(aac).codec, readHeader(aac).lossless], ['AAC', false]);
    assertNamed(aac);
  }
});

test('Ogg: Vorbis and Opus names, and a cover that runs over many pages', () => {
  assert.deepEqual([readHeader(vorbisFile()).codec, readHeader(vorbisFile()).rate, readHeader(vorbisFile()).ch], ['Vorbis', 48000, 2]);
  assert.equal(readHeader(opusFile()).codec, 'Opus');
  assertNamed(vorbisFile());
  assertNamed(opusFile());
  assert.equal(findArtworkBlob(vorbisFile()).size, 70000);
  assert.equal(findArtworkBlob(opusFile()), null);
});

test('FLAC behind an ID3 tag is still a FLAC', () => {
  const buf = concatBytes([id3Tag(false), new Uint8Array(buildFlacFile({ rate: 96000, bits: 24, comments: COMMENTS, picture: { mime: 'image/png', data: COVER } }))]).buffer;
  assert.deepEqual([readHeader(buf).codec, readHeader(buf).rate, readHeader(buf).bits], ['FLAC', 96000, 24]);
  assertNamed(buf);
  assert.equal(findArtworkBlob(buf).size, 400);
});

test('a file cut off anywhere never throws, whatever the format', () => {
  const files = [aiffFile({ rate: 44100 }), mp4File({ sound: 100 }), vorbisFile(), opusFile(),
    concatBytes([id3Tag(), new Uint8Array(buildFlacFile({ comments: COMMENTS }))]).buffer,
    concatBytes([new Uint8Array(wavFile()).subarray(0, 60), chunk('id3 ', u32leBytes, id3Tag())]).buffer];
  files.forEach(f => {
    const step = Math.max(1, Math.floor(f.byteLength / 400));
    for(let n = 0; n < f.byteLength; n += step){
      const cut = f.slice(0, n);
      assert.doesNotThrow(() => { readHeader(cut); readTags(cut, 'a.b'); readDetails(cut); findArtworkBlob(cut); }, n + ' of ' + f.byteLength);
    }
  });
});
