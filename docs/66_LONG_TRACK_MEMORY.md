# 66 · Long tracks without the extra copies

From Ken (Dec 22): "Still running into the issue with longer 15+ min tracks crashing the app. Is this likely an issue with this being a web app?" He said yes to fixing what Miziki adds on top, as one PR.

Written Dec 22 from a clone after #633. No mockup: nothing on screen changes.

---

## Why

A web app has to decode a whole track to float32 before Web Audio plays it: a 15-minute stereo song at 48 kHz is about 345 MB, and an iOS home-screen web app gets less memory than a Safari tab (docs/38_BEFORE_THE_DOMAIN.md). That part stays until the native build can stream. Two things Miziki did made it far worse.

## LM1: the loudness and hook check, a piece at a time

`library/thumbs.js`'s `healAnalysis()` measures every track once in the background, after import and on later launches until it succeeds. It decoded the track, then `analysis-client.js` copied every channel whole to hand to the worker, and `loudness.js`'s K-weighting made two float64 copies of each channel, and `hook.js` a whole mono mix. For a 15-minute song that was well over a gigabyte on top of the decode. A failed check was retried on the next launch.

- New `src/audio/track-analyzer.js`: the same loudness (BS.1770 blocks and gate), true peak, clipping count and hook as `measureTrack()`/`detectHook()`, built from pieces, holding only running totals and the 11 kHz mono copy the hook search needs (about 40 MB for 15 minutes). `tests/unit/track-analyzer.test.js` checks it against the whole-track functions at four rates and odd piece sizes: true peak, clipping and hook exactly, loudness to 1e-9 LUFS (the sum's order differs).
- `analysis-client.js` sends pieces of 10 s (`PIECE_SEC`), the next only once the worker has taken the last, so no second whole copy exists. With no Worker it runs the analyzer on the main thread, pausing between pieces.
- `healAnalysis()` drops the measurement the moment music starts (`shouldStop`), so its decode is let go before the song being played needs the memory; the track is measured on a later pass. Before decoding a long track (over `DECODE_SOLO_BYTES`) it lets go of every other kept decode but the current song's.

## LM2: AAC files count both channels

`mp4Info()` gave no channel count for AAC, and `decodedBytesFor()` treated a missing count as mono, halving the estimate: a long .m4a song didn't make room before its decode. The count is now read from the `mp4a` sample entry, and a missing count is taken as stereo.

## Not in this

- Import still decodes each new file whole once, to measure its length and trim its gapless padding.
- Playing still decodes the whole song (the web's limit). Streaming long songs through an `<audio>` element would avoid it, at the cost of scratching and gapless playback for those songs, and touches CLAUDE.md rule 9's path: a separate decision.

Unverified from here: an iPhone with a 15-minute song. If it still closes, the crash is in the playback decode itself, and the next step is that streaming decision.
