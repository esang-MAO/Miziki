/* ================= stepped image downscale (pure) =================
   HD2 (docs/42_SHARP.md): one canvas drawImage() from a large image
   straight down to a small one samples only a few source pixels per
   output pixel, which aliases fine detail and text in cover art. Halving
   repeatedly, then one last step to the exact size, averages every
   pixel on the way down -- the same rule crate/tiers.js's and
   sync/images.js's own stepped copies already follow. This file holds
   only the size sequence, so it's testable without a canvas. */

// The sizes to draw through, in order, going from a `side`-pixel square
// down to `out` pixels: each halves the one before, never below `out`,
// and the last is always `out` itself. Never upscales: when `side` is
// already `out` or smaller, the one step is `side`.
export function downscaleSteps(side, out){
  side = Math.max(1, Math.round(side));
  out = Math.max(1, Math.min(Math.round(out), side));
  const steps = [];
  let cur = side;
  while(cur > out * 2){
    cur = Math.max(out, Math.round(cur / 2));
    steps.push(cur);
  }
  if(cur !== out || !steps.length) steps.push(out);
  return steps;
}
