/* ================= stepped image downscale =================
   HD2 (docs/42_SHARP.md): one canvas drawImage() from a large image
   straight down to a small one samples only a few source pixels per
   output pixel, which aliases fine detail and text in cover art. Halving
   repeatedly, then one last step to the exact size, averages every
   pixel on the way down. The size sequence is its own function, so it's
   testable without a canvas. */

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

// Center-crops any image Blob/File to a square JPEG, at most `maxDim`
// pixels a side and never upscaled. Every square picture Miziki keeps is
// cut here: covers, thumbnails, the crate's tiers and the backed-up copies.
// The player crops square art to a circle for the label and the sleeve
// shows it square, so a centered square is what each of them wants.
export function cropSquareImage(file, maxDim, quality = 0.9){
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const sx = (img.width - side) / 2, sy = (img.height - side) / 2;
      let canvas = null, curSize = side;
      for(const next of downscaleSteps(side, maxDim)){
        const step = document.createElement('canvas');
        step.width = next; step.height = next;
        const cx = step.getContext('2d');
        cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high';
        if(canvas) cx.drawImage(canvas, 0, 0, curSize, curSize, 0, 0, next, next);
        else cx.drawImage(img, sx, sy, side, side, 0, 0, next, next);
        canvas = step; curSize = next;
      }
      URL.revokeObjectURL(img.src);
      canvas.toBlob(b => b ? resolve(b) : reject(new Error('encode failed')), 'image/jpeg', quality);
    };
    img.onerror = () => reject(new Error('could not read image'));
    img.src = URL.createObjectURL(file);
  });
}
