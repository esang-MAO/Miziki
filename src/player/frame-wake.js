// The render loop's rest (player/clock.js's frame()). With nothing moving,
// the loop looks in four times a second instead of drawing every screen
// refresh; anything that starts motion calls wakeFrame() so the first
// frame isn't up to a quarter of a second late. A leaf with no imports of
// its own, so the shell's ceremonies can call it without importing the clock.
export const FRAME_REST_MS = 250;
const AWAKE_MS = 1000;   // a touch keeps the loop awake this long past its last move

let awakeUntil = 0;
let wake = null;         // set by clock.js while it is resting

export function onFrameWake(fn){ wake = fn; }

export function wakeFrame(){
  awakeUntil = performance.now() + AWAKE_MS;
  if(wake){ const fn = wake; wake = null; fn(); }
}

// Still moving: music, a turning run-out groove, the platter coming up to
// speed or slowing down, or a hand on the screen a moment ago.
export function frameMoving(S, now){
  return !!(S.playing || (S.runout && S.runout.turning) || S.spinUp || S.spinDown || now < awakeUntil);
}

export function wireFrameWake(){
  ['pointerdown', 'pointermove', 'keydown', 'wheel', 'miziki-playback', 'visibilitychange']
    .forEach(type => document.addEventListener(type, wakeFrame, { passive: true, capture: true }));
}
