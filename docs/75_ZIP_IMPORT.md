# 75 · Open a zip

From Ken (Dec 27): "Would it be possibly for Miziki to allow users to link their Bandcamp accounts so that they can download their purchased music directly into the app in whatever format/quality available at Bandcamp", then "Mock up zip import", and on the working mockup (artifact "Miziki zip import"): "Build it, crate flips". One PR.

Written Dec 27 from a clone after #667.

---

## Why

Bandcamp gives an album as one zip, in the format you pick: FLAC, ALAC, WAV, AIFF, MP3, AAC or Ogg. Miziki took songs and folders only, so on an iPhone every record you bought had to be unzipped in Files first, then found and picked again. There is no public way for an app to sign in to a Bandcamp account and download what was bought there, so the zip is the way in.

## Decisions

From Ken (Dec 27):

1. **The crate flips to the new record** when it's on screen. Anywhere else the message has a Show button.

From the mockup he approved:

2. **No new button.** "Add songs" in Library tools is "Add songs or a zip", and the same picker takes both.
3. **Songs you already have stay in the zip, unasked.** Where the zip's copy is better, one question covers the whole record: Use the FLAC copy, or Keep mine. Using it keeps the song's id, so its plays and edits stay; the pressing follows the new quality.
4. **Nothing is uploaded, and the zip itself isn't kept.** Miziki says you can delete it, unless it held other files too, like a booklet or a video.

## ZI1: a zip becomes a record

**Changes:**

- `src/library/zip.js` (pure) reads the zip's list of files from its end, then one song at a time: a stored song is a slice of the picked file, a squashed one goes through the browser's own `DecompressionStream`. Large zips (zip64) work. Every song's checksum is checked, so a download that was cut off is named and never half added. No new package, and the CSP is unchanged.
- `src/library/zip-import.js`: what's in the zip, which songs you have, the better-copy question, and the words for how it went. The cover and any lyrics files beside the songs are used.
- `src/library/import.js`: `addFiles()` takes the zips first, one record at a time, through `addZips()`; each one's songs go through `addBatch()`, the same loop as before, so tags, loudness, sealing, sides and new editions work as they do for any other import. Room on the device is checked for each zip before it starts.
- `src/library/zip-land.js`: the flip, or the message with Show.
- `setRecordNote()` (`src/ui/path-note.js`): the message above the mini-player with a sleeve, a name and a bar. `applyInert()` leaves that message reachable over the player and an open record.

**Names:** a song in a zip with no tags of its own takes its title, number, artist and album from its file name and the zip's ("Artist - Album.zip"). This matters for AIFF, whose tags sit at the end of the file, past where `readTags()` looks.

**What it says when it can't:** damaged or cut off, a password, no music in it, not enough room, a format this device can't play, a song or two damaged in an otherwise good zip, or a record you already have.

**Tests (Claude runs):** `zip.test.js` (stored, squashed, zip64, cut off, locked, a wrong size, checksums, names) and `zip-import.test.js` (a new record, the same zip twice, a better copy used and kept, half an album finished, damaged songs, no room, two zips at once, the words), both new; `path-note` (the record message, Show), `nav-stack` (the message over an open layer). `tests/e2e/smoke.spec.js` adds a zip in the built app. In Chromium by hand: every case in the mockup, Show from Profile, Songs, the player and an open record, a better copy of the song that's playing, and a 600 MB zip.

**Preview focus (Ken runs):** on the iPhone, a large lossless album from Bandcamp, straight from Downloads: watch it count up, land and flip, then play it. Add the same zip again. Then an MP3 record you have, downloaded again as FLAC.

**Removes:** nothing in the app. What goes is unzipping in Files.

**Not in this step:** AIFF added loose or in a folder still lands as Unknown Album; that's its own fix. Signing in to Bandcamp. Opening a zip from another app's share sheet.

## ZI2: AIFF files keep their own names

From Ken (Dec 28), on the AIFF line above: "Fix loose AIFF names".

**Changes:** `aiffId3At()` (`src/library/tags/aiff.js`) walks an AIFF's chunks to the one holding its tags, which sits after the sound. The readers used to look for the letters "ID3" in the first 2 MB, so a long song never got there, and a short one stopped on the chunk's own name. Names, credits and cover all come from it, for `.aif` and `.aiff`, loose, in a folder or in a zip. A zip's AIFF now takes its names from the file first, and from the file and zip names only where it has none.

**Songs already in the library** keep the names they were saved with. Adding the same file again passes it over, so they have to be removed first and then added.

**Tests (Claude runs):** `tags.test.js` (short and long files, "ID3" inside the sound, AIFC, both spellings of the chunk, an odd length, no tags, every truncation) and `zip-import.test.js` (loose and in a zip, through `addFiles()`).

**Preview focus (Ken runs):** on the iPhone, add an AIFF album loose or as a folder: it lands as its own record, with its cover.

**Removes:** two byte-by-byte searches in `src/library/tags/index.js`.

## ZI3: adding a zip never waits for the sound

From Ken (Dec 30), with a picture of "Gira, Adding 1 of 6" on the iPhone: "Adding a zip is hit or miss, at times it freezes", and "The app is still usable, but it seems to just freeze the upload".

**Why it stopped:** before each song, the import called `ensureContext()`, which waits for `AudioContext.resume()`. That stays pending while the sound is asleep and no tap is under way, so the import waited for good on whichever song it had reached. With music on, or just after a tap, it went through. Songs added loose waited in the same place.

**Changes:**

- `decodeAudioFile()` (`src/audio/engine.js`) makes the context if there is none and never asks it to run: decoding needs its rate, not its sound. `ensureContext()` does what it did before for everything that plays.
- `inTime()` (`src/util/async.js`): each song has a time limit for reading, decoding and saving, 20 seconds and a second more for each MB, counted only while the app is awake. One that runs out is let go and the next one starts. Two running end that zip.
- A song that ran out, or a zip the phone can no longer read, is said plainly, with what to do: "Added 5 of 6 songs from “Gira”. 1 song didn’t finish, so add the zip again to get it." It isn't called damaged.
- `addFiles()` takes one pick at a time, so a zip picked again during a slow import adds nothing twice. The pickers are cleared once their files are in, so the same zip can be picked twice running.

**What a stopped import left behind:** the songs before the stuck one, saved and playable, as a record that isn't sealed. Adding the same zip again fills in the rest.

**Tests (Claude runs):** `engine.test.js` and `zip-import.test.js`, where the context now never wakes in any test: a song that never decodes, two running, one that never saves, a zip that can't be read any more, the same zip picked twice at once, loose songs. In Chromium with no tap under way, where the old code stops at "Adding 1 of 6" every time: one zip, three zips, loose songs, FLAC, WAV, MP3, Ogg and a squashed zip, 600 MB, a song that never decodes, the app closed partway and the zip added again, then Play.

**Preview focus (Ken runs):** on the iPhone, open Miziki fresh and add a zip before playing anything. Then pause a song, leave for another app, come back and add one.

**Removes:** the import's wait for the audio context.

## After

(Filled in once the plan is done.)
