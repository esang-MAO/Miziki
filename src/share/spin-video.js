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

// SV4 (docs/78_SEASON_VIDEOS.md): the same with a song in it. AAC by name
// where the browser will, since Photos and Instagram want it in an MP4.
export const SOUND_VIDEO_TYPES = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4',
  'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm',
];

// -> the first type `isSupported` accepts, or null
export function pickVideoType(isSupported, types = SPIN_VIDEO_TYPES){
  for(const t of types){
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

// "miziki-now-playing-story-10s.mp4", "miziki-autumn-2026-story-15s.mp4"
export function videoFilename(stem, format, seconds, type){
  const ext = String(type || '').startsWith('video/webm') ? 'webm' : 'mp4';
  return 'miziki-' + stem + '-' + (format === 'square' ? 'square' : 'story') + '-' + seconds + 's.' + ext;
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

// SV2 (docs/78_SEASON_VIDEOS.md): what the recorder and the preview take --
// anything that can draw itself onto a canvas at a moment in its own time.
// The spinning record as one: {draw(ctx, ms), stillAt}.
export function spinClip(scene, rpm){
  return { draw: (ctx, ms) => drawSpinFrame(ctx, scene, discAngleAt(ms, rpm)), stillAt: 0 };
}

// SV3: making a video can take a while. For as long as it does the screen is
// asked to stay on, and `onLeft` is called if the app is left: nothing is
// drawn while it's hidden. Returns what ends the watch.
export function whileOpen(onLeft){
  let over = false, awake = null;
  const onHidden = () => { if(document.visibilityState === 'hidden') onLeft(); };
  document.addEventListener('visibilitychange', onHidden);
  try{ navigator.wakeLock.request('screen').then(lock => { if(over) lock.release(); else awake = lock; }, () => {}); }
  catch(_e){} // no wake lock here -- the phone's own auto-lock decides
  return () => {
    if(over) return;
    over = true;
    document.removeEventListener('visibilitychange', onHidden);
    if(awake) awake.release().catch(() => {});
  };
}

// VQ1 (docs/79_VIDEO_QUALITY.md): only where share/video-file.js can't.
// Records `seconds` of `clip` as it draws onto `canvas`. Resolves to
// {blob, type}. `onProgress(0..1)` as it goes; `signal` (an AbortSignal)
// stops it early and rejects with an AbortError. `sound` (SV4, clip-song.js's
// loadSong()) goes in under it, and is stopped however this ends.
export function recordClip({ canvas, clip, seconds, onProgress, signal, sound }){
  return new Promise((resolve, reject) => {
    const MR = globalThis.MediaRecorder;
    const type = pickVideoType(t => MR.isTypeSupported(t), sound ? SOUND_VIDEO_TYPES : SPIN_VIDEO_TYPES);
    if(!type){ reject(new Error('no video type')); return; }
    const ctx = canvas.getContext('2d');
    clip.draw(ctx, 0);
    const drawn = canvas.captureStream(SPIN_VIDEO_FPS);
    const stream = sound ? new globalThis.MediaStream([...drawn.getTracks(), ...sound.tracks]) : drawn;
    let rec;
    try{ rec = new MR(stream, Object.assign({ mimeType: type, videoBitsPerSecond: clip.bitsPerSecond || 16000000 }, sound && { audioBitsPerSecond: 192000 })); }
    catch(e){ stream.getTracks().forEach(t => t.stop()); if(sound) sound.stop(); reject(e); return; }
    const chunks = [];
    let raf = 0, start = 0, stopped = false, left = false, silent = false;
    const done = whileOpen(() => { left = true; finish(); });
    const finish = () => { if(stopped) return; stopped = true; cancelAnimationFrame(raf); if(sound) sound.stop();
      done(); if(rec.state !== 'inactive') rec.stop(); };
    rec.ondataavailable = e => { if(e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      if(signal && signal.aborted){ reject(new DOMException('stopped', 'AbortError')); return; }
      if(left){ reject(Object.assign(new Error('left the app'), { name: 'LeftError' })); return; }
      if(silent){ reject(Object.assign(new Error('the sound stopped'), { name: 'SongError' })); return; }
      resolve({ blob: new Blob(chunks, { type: type.split(';')[0] }), type });
    };
    rec.onerror = e => { finish(); reject(e.error || e); };
    if(signal) signal.addEventListener('abort', finish, { once: true });
    const total = seconds * 1000;
    const frame = now => {
      if(stopped) return;
      // a call or Siri takes the sound away, and the song with it
      if(sound && !sound.running()){ silent = true; finish(); return; }
      if(!start){ start = now; if(sound) sound.start(); }
      const ms = now - start;
      clip.draw(ctx, Math.min(ms, total));
      if(onProgress) onProgress(Math.min(1, ms / total));
      if(ms >= total){ finish(); return; }
      raf = requestAnimationFrame(frame);
    };
    rec.start(1000);
    raf = requestAnimationFrame(frame);
  });
}

// the sheet's live preview: `clip` playing on `canvas`, over again when it
// has an end (clip.seconds), until the returned stop function is called.
// Under Reduce Motion it is the one frame at clip.stillAt.
export function startClipPreview(canvas, clip, reduceMotion){
  const ctx = canvas.getContext('2d');
  clip.draw(ctx, reduceMotion ? clip.stillAt : 0);
  if(reduceMotion) return () => {};
  let raf = 0, start = 0, on = true;
  const frame = now => {
    if(!on) return;
    if(!start) start = now;
    const ms = now - start;
    clip.draw(ctx, clip.seconds ? ms % (clip.seconds * 1000) : ms);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => { on = false; cancelAnimationFrame(raf); };
}
