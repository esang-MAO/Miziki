/* SR2 (docs/56_SHARE_ROOM.md): the spinning Now Playing card -- a short,
   silent video of the card with its record turning at its real speed
   (33⅓ or 45 rpm, 200° or 270° a second). The card is drawn once without
   the record (composePlayerShareImage({withDisc:false})), the record once
   on its own canvas, and each frame puts the record down turned to the
   right angle, with a still band of light across its grooves so a plain
   black record reads as turning too.

   Recording uses the browser's own MediaRecorder on the canvas's stream,
   so there's no encoder to ship: it runs in real time (a 10 second clip
   takes 10 seconds to make) and comes out as an MP4 where the browser
   can make one (Safari, recent Chrome) and WebM elsewhere. Nothing here
   touches the DOM at import, so the pure parts are tested under Node. */

export const SPIN_VIDEO_SECONDS = [5, 10, 15];
export const SPIN_VIDEO_FPS = 30;

// MP4 first, because Instagram, Messages and the iPhone's own Photos take
// it everywhere; WebM only when the browser can't make an MP4
export const SPIN_VIDEO_TYPES = [
  'video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1', 'video/mp4',
  'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm',
];

// -> the first type `isSupported` accepts, or null
export function pickVideoType(isSupported){
  for(const t of SPIN_VIDEO_TYPES){
    try{ if(isSupported(t)) return t; }catch(_e){} // a browser that throws on the question can't make that type
  }
  return null;
}

// whether this browser can record the card at all
export function canRecordSpinVideo(g = globalThis){
  try{
    const MR = g.MediaRecorder;
    const proto = g.HTMLCanvasElement && g.HTMLCanvasElement.prototype;
    if(!MR || !proto || typeof proto.captureStream !== 'function') return false;
    return !!pickVideoType(t => typeof MR.isTypeSupported === 'function' && MR.isTypeSupported(t));
  }catch(_e){ return false; }
}

// the record's angle (degrees) `ms` into the clip at `rpm`: rpm × 6° a second
export function discAngleAt(ms, rpm){
  return ((ms / 1000) * rpm * 6) % 360;
}

// "miziki-now-playing-story-10s.mp4"
export function spinVideoFilename(format, seconds, type){
  const ext = String(type || '').startsWith('video/webm') ? 'webm' : 'mp4';
  return 'miziki-now-playing-' + (format === 'square' ? 'square' : 'story') + '-' + seconds + 's.' + ext;
}

// one frame: the card, the record's shadow, the record turned to
// `angleDeg`, and the still light on its grooves. `scene`: {bg, disc,
// cx, cy, r, drawShadow} -- bg and disc are canvases, disc is 2r+4 square.
export function drawSpinFrame(ctx, scene, angleDeg){
  const { bg, disc, cx, cy, r } = scene;
  ctx.drawImage(bg, 0, 0);
  if(scene.drawShadow) scene.drawShadow(ctx, cx, cy, r);
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(angleDeg * Math.PI / 180);
  ctx.drawImage(disc, -disc.width / 2, -disc.height / 2);
  ctx.restore();
  if(typeof ctx.createConicGradient !== 'function') return;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
  ctx.arc(cx, cy, r * 0.36, 0, Math.PI * 2, true);
  ctx.clip('evenodd');
  const sheen = ctx.createConicGradient(-Math.PI / 4, cx, cy);
  [[0, 0], [0.06, .10], [0.12, 0], [0.5, 0], [0.56, .07], [0.62, 0], [1, 0]]
    .forEach(([p, a]) => sheen.addColorStop(p, 'rgba(255,255,255,' + a + ')'));
  ctx.fillStyle = sheen; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();
}

// draws the card's scene onto `canvas` and records `seconds` of it.
// Resolves to {blob, type}. `onProgress(0..1)` as it goes; `signal` (an
// AbortSignal) stops it early and rejects with an AbortError.
export function recordSpinVideo({ canvas, scene, rpm, seconds, onProgress, signal }){
  return new Promise((resolve, reject) => {
    const MR = globalThis.MediaRecorder;
    const type = pickVideoType(t => MR.isTypeSupported(t));
    if(!type){ reject(new Error('no video type')); return; }
    const ctx = canvas.getContext('2d');
    drawSpinFrame(ctx, scene, 0);
    const stream = canvas.captureStream(SPIN_VIDEO_FPS);
    let rec;
    try{ rec = new MR(stream, { mimeType: type, videoBitsPerSecond: 8000000 }); }
    catch(e){ stream.getTracks().forEach(t => t.stop()); reject(e); return; }
    const chunks = [];
    let raf = 0, start = 0, stopped = false;
    const finish = () => { if(stopped) return; stopped = true; cancelAnimationFrame(raf); if(rec.state !== 'inactive') rec.stop(); };
    rec.ondataavailable = e => { if(e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      if(signal && signal.aborted){ reject(new DOMException('stopped', 'AbortError')); return; }
      resolve({ blob: new Blob(chunks, { type: type.split(';')[0] }), type });
    };
    rec.onerror = e => { finish(); reject(e.error || e); };
    if(signal) signal.addEventListener('abort', finish, { once: true });
    const total = seconds * 1000;
    const frame = now => {
      if(stopped) return;
      if(!start) start = now;
      const ms = now - start;
      drawSpinFrame(ctx, scene, discAngleAt(ms, rpm));
      if(onProgress) onProgress(Math.min(1, ms / total));
      if(ms >= total){ finish(); return; }
      raf = requestAnimationFrame(frame);
    };
    rec.start(1000);
    raf = requestAnimationFrame(frame);
  });
}

// the sheet's live preview: the record turning on `canvas` until the
// returned stop function is called. Still under Reduce Motion.
export function startSpinPreview(canvas, scene, rpm, reduceMotion){
  const ctx = canvas.getContext('2d');
  drawSpinFrame(ctx, scene, 0);
  if(reduceMotion) return () => {};
  let raf = 0, start = 0, on = true;
  const frame = now => {
    if(!on) return;
    if(!start) start = now;
    drawSpinFrame(ctx, scene, discAngleAt(now - start, rpm));
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => { on = false; cancelAnimationFrame(raf); };
}
