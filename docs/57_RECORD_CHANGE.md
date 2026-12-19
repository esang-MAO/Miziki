# 57 · A real record change

**Goal:** changing records should look like it does on a turntable. The old record goes back in its sleeve, the new one comes out of its own sleeve and lands on the platter, and the platter comes up to speed before the music starts.

Mockup Ken approved on Dec 19, 2026: today's change beside the proposed one, played with the app's own keyframes, and the mini-player's version.

## What was wrong

1. **Records faded.** The old record faded out as it slid toward its sleeve, and the new one faded in from under a sleeve sitting on the platter. Neither went into or came out of anything.
2. **No spin-up.** The platter was stopped during the change, then jumped straight to full speed when the music started (`player/clock.js`'s `frame()`).
3. **The mini-player swapped the art instantly** when the full player was closed, which is most of the time.

## Decisions

1. **The old record slides behind its sleeve's edge.** It lifts (scale 1.04) and slides into the sleeve parked at 62% of the platter's width, with no fade; the sleeves paint over the record, so the sleeve's edge hides it. The sleeve then leaves downward with it.
2. **The new sleeve parks beside the platter** (600 ms), with its record under it. Once the record is decoded (the same hold as before, capped at 2 s), it slides out over the platter (700 ms), the sleeve leaves to the right (500 ms), and the record drops onto the spindle (260 ms: the lift's 1.04 down through .995 to 1).
3. **The platter spins up over 600 ms** (smoothstep, `spinUpShare()`) before the music starts. This ends every pull, a fresh one onto an empty platter included, so the platter never jumps to speed.
4. **A sealed record still arrives over the platter**, where its shrink-wrap can be peeled, then emerges as before.
5. **A tap still skips to the end.** The new steps are stage classes `interruptStartSequence()` knows, so a tap lands the record and starts the music at once.
6. **Shuffle stays an instant switch,** since a change before every song would add about three seconds between tracks. Reduce Motion, Sleeve pull off and a hidden page skip it, as before.
7. **The mini-player's own change** when the full player is closed: the old record's sleeve comes over it, drops away with the record inside, and the new record rises into place, all inside the small square. It's only visual, so the music starts exactly when it did before.

## RC1: the change and the spin-up

**Changes:**
- `shell/ceremony-timing.js`: `CHANGE_TIMELINE` gains `slideOutMs`, `sleeveLeaveMs`, `dropMs`, `spinUpMs`; `spinUpShare()`.
- `styles/03-sleeve-pull.css`: `changeDisc`/`changeSleeveOut` slide without fading; `sleevePark`, `discSlideOut`, `sleeveLeaveRight`, `discDrop` and their stage classes.
- `shell/start-sequence.js`: the swap branch parks, holds, slides out, drops and spins up; `spinUpThenStart()` ends every pull. The new classes are in `STAGE_CLASSES` and in `interruptStartSequence()`'s "was active" check.
- `shell/put-away.js`: `startSpinUp()`/`clearSpinUp()`; `S.spinUp` (state); `player/clock.js`'s `frame()` turns the platter at `S.platterRate × spinUpShare()` and drops `S.spinUp` once playback runs.
- Rule 9: `play()`, `startSource()` and `transport.js` are untouched; the sequence's awaits before `startAudio()` gain the 600 ms spin-up, after the same ceremony waits that were already there.

## RC2: the mini-player

**Changes:** `shell/mini-player.js`'s `runMiniChange()` (Web Animations on a stand-in for the old record and sleeve, and a rise on the real indicator), called from `updateShellAlbum()` on a change with the player closed; `styles/08-shell.css`'s `.mini-change`.

**Tests (Claude runs):** `tests/unit/ceremony-timing.test.js` for the new timeline and `spinUpShare()`; the ceremony tests' stand-ins gain the spin-up. Lint, unit, cycles, doc links, build.

**Preview focus (Ken runs, on iPhone and desktop):** with the player open, play a record from another album: the old record slides behind its sleeve, the sleeve drops away, the new sleeve parks at the side, the record slides out, drops, the platter spins up, then the music. Tap during it: the music starts at once. A sealed record: still peels over the platter. With the player closed, change albums from the library: the mini-player's square shows the change. Shuffle: instant, as before.
