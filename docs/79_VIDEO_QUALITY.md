# 79 · Sharper, smoother share videos

Ken asked (Dec 30), on seeing the season video with a song: "also want to improve the quality of the video that is made".

Written Dec 30 from a clone at `ba407df`.

## VQ1: a frame at a time

A share video was recorded off the canvas as it played (`MediaRecorder`), 30 frames a second at 8 megabits for a season and 5 for a year. The recorder works live. When the phone is busy it leaves frames out, and the sharpness it keeps is its own choice.

**Read first:** `src/share/spin-video.js`, `src/share/clip-song.js`, `src/share/sheet.js`.

**Changes:**
- `src/share/video-file.js` (new): `videoPlan()` asks what this browser can encode, and `encodeClip()` draws each frame and hands it to the phone's own H.264 encoder (WebCodecs).
- `src/share/mp4.js` (new): puts the encoded pictures and sound into an MP4. No package does it for us, so nothing is added to `package.json`.
- `src/share/spin-video.js`: `recordClip()` stays for browsers that can't, now at 16 megabits. `whileOpen()` is the screen and the leaving-the-app watch, shared by both.
- `src/share/clip-song.js`: `mixSong()` mixes the whole sound ahead of time, and `liveSound()` plays it to the recorder.
- `src/share/clip-parts.js`: `windGroove()` draws each finished stretch of groove once, whole. It used to be added to every frame, and each join thickened the line a little.
- `src/share/year-scene.js`: the groove and label are drawn at twice their size, since they turn, and turning softened them.
- `src/share/room-kit.js`: the dark room's gradient no longer shows bands.
- `src/share/sheet.js`, `miziki.html`: the finished video takes the preview's place, with the browser's own controls.

**Decisions:**
1. **60 frames a second,** and 30 where the phone says 60 is too much. Still 1080 across, which is what stories show.
2. **16 megabits a second, 12 for a year.** That is about what an iPhone's camera gives the same size. A season comes to 30 MB at most, a year to about 75.
3. **What it needs:** the encoder is in Safari from 16.4, and its sound half from Safari 26. An older iPhone making a video with a song goes back to the recorder, and so does any browser whose encoder gives up partway.
4. **The Now Playing video gets it too.** It is the same button.
5. **A song isn't heard while the video is made any more,** because making it no longer takes as long as playing it. The finished video can be played on the sheet instead, before it's shared. This replaces decision 5 of SV4.
6. **Leaving the app still stops it,** with the same note.

**Tests:** `video-file.test.js` (the file's index against every sample, frames out of order, each frame at its own moment, every way it can stop), `clip-song.test.js`, `share.test.js` (the finished video in the preview's place, the recorder when the encoder can't).

The MP4 was also checked with ffmpeg: a video it encoded, put into our file and read back, matches frame for frame with no warnings.

**Preview focus (Ken), on the iPhone:** make a season video with a song and one Now Playing video. Play each on the sheet, then in Photos. The record and the needle should move smoothly the whole way, and the sound should start and end with the picture.

**Removes:** nothing on screen.

## VQ2: the song went missing on the iPhone

Ken, Dec 30, after making one: "The video is sharper but now the sound is not attaching to the video".

An MP4 carries two bytes that tell a player what its AAC is. We took them from the encoder, as the WebCodecs spec says to. Safari's encoder hands over a 39-byte wrapper with those two bytes inside ([WebKit bug 302253](https://bugs.webkit.org/show_bug.cgi?id=302253), fixed in WebKit in October 2026 but not yet in a Safari we can count on). We wrapped it again, and the sound was in the file with nothing able to play it. The same file, built here with an iPhone's wrapper, fails the same way in ffmpeg.

**Changes:**
- `src/share/mp4.js`: writes the two bytes itself, since the app always asks for the same sound.
- `src/share/video-file.js`: sound that comes out of the encoder short goes to the recorder instead.
- `src/share/clip-song.js`: a mix that is silent all through is an error. The sheet says the song couldn't go in, and never hands over a quiet video in its place.

**Tests:** `video-file.test.js`, `clip-song.test.js`.

**Preview focus (Ken), on the iPhone:** make a season video with a song. Play it on the sheet, then in Photos.

**Removes:** nothing.
