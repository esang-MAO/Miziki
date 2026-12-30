import { S, current } from '../state.js';
import { $, el } from '../util/dom.js';
import { resolveLook } from '../record-art/looks.js';
import { currentDayPosition } from '../sundown/solar.js';
import { composePlayerShareImage, composeSpinScene, formatStickerText } from './now-playing-card.js';
import { composePressingsShareImage } from './pressings-card.js';
import { composeSeasonScene } from './season-scene.js';
import { composeYearScene } from './year-scene.js';
import { videoPlan, encodeClip } from './video-file.js';
import { canRecordSpinVideo, recordClip, startClipPreview, spinClip, videoFilename } from './spin-video.js';
import { ensureContext, decodeAudioFile } from '../audio/engine.js';
import { canRecordSong, songMenu, songParts, mixSong, liveSound } from './clip-song.js';
import { renderSongPicker } from './song-picker.js';
import { weatherSky } from './room-kit.js';
import { displayShelfFinish, shelfFinishInfo } from '../profile/shelf-finish.js';
import { skyLocation, skySvg } from '../profile/night-sky.js';
import { lastWeather } from '../weather/weather.js';
import { RPM_33 } from '../record-art/format.js';
import { openLayer } from '../shell/nav-stack.js';
import { queueSave } from '../storage/meta.js';
import { logError } from '../util/debug-log.js';

/* SH1 (docs/18_SHARE.md): one share sheet, cards read from the DOM (the
   sheet's own chips) for style/format, everything else (the pixels)
   comes from the pure composers above. Live preview re-renders are
   debounced ~100ms so rapid taps don't each trigger a full recompose.
   BD11 (docs/38_BEFORE_THE_DOMAIN.md) removed three of the five original
   cards (Record, Crate, Season) and their entry points. SV2 (docs/
   78_SEASON_VIDEOS.md) brought a season back as a video of its groove, and
   SV3 a year as a video of a two-disc record. */

// one entry per card: the head title ("Share · <name>"), the kebab-case
// token its filename uses, and which Include toggles it offers (label
// text, keyed the same way as S.shareSelectionByCard[card]) -- pressings
// has none at all (SH1 item 3).
const CARD_TITLES = { nowPlaying:'Now playing', pressings:'Pressings', seasonVideo:'Season', yearVideo:'Year' };
const CARD_FILENAMES = { nowPlaying:'now-playing', pressings:'pressings' };
const INCLUDE_LABELS = {
  nowPlaying: { phase:'Time of day' },
  pressings: {},
  seasonVideo: { phase:'Time of day' },
  yearVideo: { phase:'Time of day' },
};

let currentCard = 'nowPlaying';
let currentData = null;

export function shareSelectedStyle(rowId){
  const b = document.querySelector('#' + rowId + ' .share-style-chip[aria-pressed="true"]');
  return b ? b.dataset.style : 'room';
}
export function shareSelectedFormat(segId, fallback){
  const b = document.querySelector('#' + segId + ' [aria-pressed="true"]');
  return b ? b.dataset.format : fallback;
}
function canShareFiles(){
  try{ return !!(navigator.canShare && navigator.share && navigator.canShare({files:[new File([''], 'x.png', {type:'image/png'})]})); }
  catch(_e){ return false; }
}
function canCopyImages(){ return !!(navigator.clipboard && window.ClipboardItem); }
export function updateShareActionButtons(shareBtn, saveBtn, copyBtn){
  const canShare = canShareFiles();
  shareBtn.style.display = canShare ? '' : 'none';
  saveBtn.classList.toggle('ghost', canShare);
  saveBtn.classList.toggle('share-primary', !canShare);
  copyBtn.style.display = canCopyImages() ? '' : 'none';
}
function shareExportToBlob(canvas, cb){ canvas.toBlob(cb, 'image/png'); }
export function shareDoSave(canvas, filename){
  shareExportToBlob(canvas, blob => {
    if(!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  });
}
export function shareDoShare(canvas, filename){
  shareExportToBlob(canvas, blob => {
    if(!blob) return;
    const file = new File([blob], filename, {type:'image/png'});
    if(navigator.canShare && navigator.canShare({files:[file]})) navigator.share({files:[file], title:'Miziki'}).catch(()=>{});
  });
}
export function shareDoCopy(canvas){
  shareExportToBlob(canvas, blob => {
    if(!blob || !canCopyImages()) return;
    navigator.clipboard.write([new ClipboardItem({'image/png': blob})]).catch(()=>{});
  });
}

// "now-playing", or the season's own name ("autumn-2026")
function fileStem(){ return (currentData && currentData.stem) || CARD_FILENAMES[currentCard] || currentCard; }

// the filename the sheet's own Save/Share buttons use for whichever card
// is currently open: miziki-<card>-<format>.png (SH1 item 5)
export function shareFilename(){
  const format = shareSelectedFormat('shareFormatSeg', S.shareFormatByCard[currentCard]);
  return 'miziki-' + fileStem() + '-' + format + '.png';
}

// Now Playing's own data gather, under its card key rather than a
// dedicated player-sheet render function. Every other card's data is
// gathered by its own entry point screen and
// handed in via openShareSheet({card, data}), per each card's own SH3/
// SH4/SH6 doc entry ("data is gathered by the gatefold", etc.) -- Now
// Playing is the one exception, since the sheet already reads current()/
// S.pos live the same way renderPlayerShareCanvas always has.
// SR1 (docs/56_SHARE_ROOM.md): the room the Room style paints -- the
// user's room colour as the profile shows it (displayShelfFinish), with
// the weather or the real night sky it is showing right now.
export function gatherRoom(){
  const room = { id: displayShelfFinish(S.shelfFinish, S.roomsFound) };
  try{
    if(room.id === 'weather'){
      const sky = weatherSky(lastWeather());
      if(sky) room.sky = sky;
    } else if(room.id === 'sky'){
      const { lat, lon } = skyLocation();
      room.skyImageURL = 'data:image/svg+xml,' + encodeURIComponent(skySvg({ lat, lon, date: new Date(), width: 1080, height: 1200 }).svg);
    }
  }catch(_e){} // no weather or sky to hand -- the room's stand-in sky
  return room;
}

function recordRpm(){ return (S.recordFormat && S.recordFormat.speed) || RPM_33; }

function gatherNowPlayingData(){
  const t = current();
  if(!t) return null;
  // DA6 (docs/DAY_ARC.md): currentDayPosition(), not realDayPosition() --
  // the card is "a picture of what's on screen," per the doc's own
  // wording, so it shows the previewed phase while Preview the day is
  // active, the same as every other on-screen Sundown readout.
  return { track: t, look: resolveLook(t), mode: S.mode, year: t.details && t.details.year,
    phase: currentDayPosition().phase, includePhase: S.shareSelectionByCard.nowPlaying.phase !== false,
    ownerName: S.profile.name || null, room: gatherRoom(), formatText: formatStickerText(S.recordFormat) };
}

// SV2, SV3: the cards that are drawn as a clip of their own, in the room on
// the profile now. The picture is the clip's closing frame.
const CLIP_CARDS = { seasonVideo: composeSeasonScene, yearVideo: composeYearScene };
function composeCardClip(format){
  return CLIP_CARDS[currentCard]({ format, data: Object.assign({ room: gatherRoom(), includePhase: S.shareSelectionByCard[currentCard].phase !== false }, currentData) });
}

async function composeForCurrentCard(style, format){
  if(currentCard in CLIP_CARDS){
    const clip = await composeCardClip(format), canvas = document.createElement('canvas');
    canvas.width = clip.width; canvas.height = clip.height;
    clip.draw(canvas.getContext('2d'), clip.stillAt);
    return canvas;
  }
  if(currentCard === 'pressings') return composePressingsShareImage({style, format, data: currentData ? Object.assign({ room: gatherRoom() }, currentData) : currentData});
  return composePlayerShareImage({style, format, data: gatherNowPlayingData()});
}

/* SR2 (docs/56_SHARE_ROOM.md): Picture or Video. Video is the Now Playing
   card with its record turning, 5, 10 or 15 seconds long. The preview
   turns while Video is picked; "Make video" records it (in real time) and
   then Share/Save hand over the finished file -- two taps, because a
   phone only lets a page open the share sheet straight after a tap, and
   making the video takes longer than that allows. */
// SV2: a season or a year is a video first, Now Playing a picture
const mediaByCard = { nowPlaying:'picture', seasonVideo:'video', yearVideo:'video' };
let videoSeconds = 5;
let stopPreview = () => {};
let recording = null;      // AbortController while a video is being made
let madeVideo = null;      // {blob, type, format, seconds, url}

// SV4 (docs/78_SEASON_VIDEOS.md): a song for a season's or a year's video.
// None until one is picked, each time the sheet opens.
let songs = [], song = null, songsOpen = false;
function renderSong(){
  const host = $('#shareSong');
  if(!host) return;
  host.hidden = !songs.length || !inVideoMode();
  if(host.hidden) return;
  renderSongPicker(host, { choices: songs, picked: song, open: songsOpen,
    onOpen: () => { songsOpen = !songsOpen; renderSong(); },
    onPick: choice => { song = choice; songsOpen = false; $('#shareVideoNote').hidden = true; queueShareRender(); } });
}

function videoOffered(){ return currentCard in mediaByCard && canRecordSpinVideo(); }
function inVideoMode(){ return videoOffered() && mediaByCard[currentCard] === 'video'; }
// a season or a year is as long as its records need; Now Playing is 5, 10 or 15
function clipSeconds(){ return (currentClip && currentClip.seconds) || videoSeconds; }
function prefersReducedMotion(){
  try{ return !!(globalThis.matchMedia && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  catch(_e){ return false; }
}
// VQ1 (docs/79_VIDEO_QUALITY.md): the finished video stands where its preview
// did, with the browser's own controls, so what's shared can be seen and
// heard first
function showMade(){
  const made = $('#shareMade'), canvas = $('#shareCanvas');
  canvas.hidden = !!madeVideo; made.hidden = !madeVideo;
  if(!madeVideo) return;
  made.loop = !madeVideo.song; made.muted = !madeVideo.song;
  made.src = madeVideo.url;
  const playing = made.play();
  if(playing) playing.catch(() => {}); // sound needs a tap here -- the play button is right there
}
function discardVideo(){
  if(!madeVideo) return;
  const made = $('#shareMade');
  made.pause(); made.removeAttribute('src'); made.load();
  const { url } = madeVideo;
  setTimeout(() => URL.revokeObjectURL(url), 4000); // a save may still be reading it
  madeVideo = null;
  showMade();
}
function stopRecording(){ if(recording){ recording.abort(); recording = null; } }

let shareRenderTimer = null;
let renderTurn = 0;        // a season's covers take a moment to load: only the newest render may draw
async function renderShareCanvas(){
  const turn = ++renderTurn;
  stopPreview(); stopPreview = () => {};
  const style = shareSelectedStyle('shareStyleRow');
  const format = shareSelectedFormat('shareFormatSeg', S.shareFormatByCard[currentCard]);
  const target = $('#shareCanvas');
  if(inVideoMode()){
    const clip = await composeClip(style, format);
    if(turn !== renderTurn) return;
    if(clip){
      target.width = clip.width; target.height = clip.height;
      if(!recording) stopPreview = startClipPreview(target, clip, prefersReducedMotion());
      currentClip = clip;
      updateVideoActions();
      return;
    }
  }
  currentClip = null;
  const canvas = await composeForCurrentCard(style, format);
  if(turn !== renderTurn) return;
  target.width = canvas.width; target.height = canvas.height;
  target.getContext('2d').drawImage(canvas, 0, 0);
}
let currentClip = null;
async function composeClip(style, format){
  if(currentCard in CLIP_CARDS) return composeCardClip(format);
  const data = gatherNowPlayingData();
  const scene = data ? await composeSpinScene({ style, format, data }) : null;
  return scene && Object.assign(spinClip(scene, recordRpm()), { width: scene.bg.width, height: scene.bg.height });
}
export function queueShareRender(){
  discardVideo(); stopRecording();
  updateVideoActions();
  clearTimeout(shareRenderTimer); shareRenderTimer = setTimeout(renderShareCanvas, 100);
}

// which buttons show: Picture keeps the old three; Video shows "Make
// video" until one is made, then Share/Save for the file
function updateVideoActions(){
  const shareBtn = $('#shareShareBtn'), saveBtn = $('#shareSave'), copyBtn = $('#shareCopy'), makeBtn = $('#shareMakeVideo');
  const media = $('#shareMediaSeg'), lengths = $('#shareLengthSeg');
  if(!makeBtn || !media) return;
  media.hidden = !videoOffered();
  lengths.hidden = !inVideoMode() || currentCard !== 'nowPlaying';
  renderSong();
  if(!inVideoMode()){
    makeBtn.hidden = true;
    saveBtn.textContent = 'Save image';
    saveBtn.style.display = '';
    updateShareActionButtons(shareBtn, saveBtn, copyBtn);
    return;
  }
  copyBtn.style.display = 'none';
  if(madeVideo){
    makeBtn.hidden = true;
    const file = new File([madeVideo.blob], 'x.' + (madeVideo.type.startsWith('video/webm') ? 'webm' : 'mp4'), {type: madeVideo.blob.type});
    let canShare = false;
    try{ canShare = !!(navigator.canShare && navigator.share && navigator.canShare({files:[file]})); }catch(_e){}
    shareBtn.style.display = canShare ? '' : 'none';
    saveBtn.style.display = '';
    saveBtn.textContent = 'Save video';
    saveBtn.classList.toggle('ghost', canShare);
    saveBtn.classList.toggle('share-primary', !canShare);
  } else {
    makeBtn.hidden = false;
    makeBtn.disabled = !!recording;
    if(!recording) makeBtn.textContent = currentClip || currentCard === 'nowPlaying' ? 'Make a ' + clipSeconds() + '-second video' : 'Make a video';
    shareBtn.style.display = 'none';
    saveBtn.style.display = 'none';
  }
}

export function setShareMedia(mode){
  mediaByCard[currentCard] = mode === 'video' ? 'video' : 'picture';
  document.querySelectorAll('#shareMediaSeg [data-media]').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.media === mediaByCard[currentCard])));
  queueShareRender();
}
export function setShareVideoSeconds(seconds){
  videoSeconds = [5, 10, 15].includes(Number(seconds)) ? Number(seconds) : 5;
  document.querySelectorAll('#shareLengthSeg [data-seconds]').forEach(b =>
    b.setAttribute('aria-pressed', String(Number(b.dataset.seconds) === videoSeconds)));
  discardVideo(); updateVideoActions();
}

// a frame at a time where the browser can, and recorded as it plays where
// it can't or its encoder gives up
async function makeClip(job){
  const { width, height } = job.canvas, plan = await videoPlan({ width, height, clip: job.clip, sound: job.sound });
  if(plan){
    try{ return await encodeClip(Object.assign({ plan }, job)); }
    catch(e){ if(!e || e.name !== 'EncodeError') throw e; logError('share video encoder', e); }
  }
  return recordClip(Object.assign({}, job, { sound: job.sound && liveSound(job.sound) }));
}

export async function shareMakeVideo(){
  if(!inVideoMode() || recording || !currentClip) return;
  const clip = currentClip;
  const format = shareSelectedFormat('shareFormatSeg', S.shareFormatByCard[currentCard]);
  const seconds = clipSeconds();
  stopPreview(); stopPreview = () => {};
  recording = new AbortController();
  const ctl = recording;
  const makeBtn = $('#shareMakeVideo'), note = $('#shareVideoNote');
  updateVideoActions();
  note.hidden = true;
  try{
    if(song) makeBtn.textContent = 'Getting your song…';
    const sound = song ? await mixSong(songParts(song.songs, clip.cuts || [0], seconds), seconds, { ensureContext, decodeAudioFile }) : null;
    if(recording !== ctl) return;
    const out = await makeClip({ canvas: $('#shareCanvas'), clip, seconds, signal: ctl.signal, sound,
      onProgress: p => { makeBtn.textContent = 'Making your video… ' + Math.round(p * 100) + '%'; } });
    if(recording !== ctl) return;
    madeVideo = { blob: out.blob, type: out.type, format, seconds, song: !!sound, url: URL.createObjectURL(out.blob) };
  }catch(e){
    if(recording !== ctl || (e && e.name === 'AbortError')) return;
    note.textContent = e && e.name === 'LeftError' ? 'The video stopped when Miziki went to the background. Keep it open until it’s made.'
      : e && e.name === 'SongError' ? 'The song couldn’t go in this time. Try again, or make it with no song.'
      : "This phone couldn't make the video. The picture still works.";
    note.hidden = false;
  }finally{
    if(recording === ctl){
      recording = null;
      if(madeVideo) showMade();
      else if(currentClip === clip) stopPreview = startClipPreview($('#shareCanvas'), clip, prefersReducedMotion());
      updateVideoActions();
    }
  }
}

// the Share/Save buttons: the picture, or the made video in Video mode
export function shareActionShare(){
  if(inVideoMode()){
    if(!madeVideo) return;
    const file = new File([madeVideo.blob], videoFilename(fileStem(), madeVideo.format, madeVideo.seconds, madeVideo.type), {type: madeVideo.blob.type});
    if(navigator.canShare && navigator.canShare({files:[file]})) navigator.share({files:[file], title:'Miziki'}).catch(()=>{});
    return;
  }
  shareDoShare($('#shareCanvas'), shareFilename());
}
export function shareActionSave(){
  if(inVideoMode()){
    if(!madeVideo) return;
    const a = document.createElement('a');
    a.href = madeVideo.url; a.download = videoFilename(fileStem(), madeVideo.format, madeVideo.seconds, madeVideo.type);
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    return;
  }
  shareDoSave($('#shareCanvas'), shareFilename());
}

// rebuilds #shareToggles for whichever card is open -- each button is
// wired inline here (not via a static delegated listener in wiring/
// share.js) since the set of buttons itself changes on every open.
function buildIncludeToggles(card){
  const host = $('#shareToggles');
  host.textContent = '';
  const labels = INCLUDE_LABELS[card] || {};
  const keys = Object.keys(labels);
  $('#shareIncludeLabel').hidden = keys.length === 0;
  const selection = S.shareSelectionByCard[card] || {};
  keys.forEach(key => {
    const b = el('button', 'cta ghost', labels[key]);
    b.type = 'button';
    b.dataset.section = key;
    b.setAttribute('aria-pressed', String(selection[key] !== false));
    b.addEventListener('click', () => {
      selection[key] = !selection[key];
      b.setAttribute('aria-pressed', String(selection[key]));
      queueSave(); queueShareRender();
    });
    host.appendChild(b);
  });
}

export async function openShareSheet(opts){
  const { card, data } = opts || {};
  currentCard = CARD_TITLES[card] ? card : 'nowPlaying';
  currentData = data || null;
  $('#shareHeadTitle').textContent = 'Share · ' + ((currentData && currentData.title) || CARD_TITLES[currentCard]);
  const format = S.shareFormatByCard[currentCard] || 'square';
  document.querySelectorAll('#shareStyleRow .share-style-chip').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.style === S.shareStyle)));
  document.querySelectorAll('#shareFormatSeg [data-format]').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.format === format)));
  buildIncludeToggles(currentCard);
  // the groove's seven colours need a dark ground, so these have one style
  $('#shareStyleLabel').hidden = $('#shareStyleRow').hidden = currentCard in CLIP_CARDS;
  // SR1: the Room chip's swatch is the user's own room colour
  const roomSwatch = document.querySelector('#shareStyleRow .style-room');
  if(roomSwatch && roomSwatch.style) roomSwatch.style.background = shelfFinishInfo(displayShelfFinish(S.shelfFinish, S.roomsFound)).sky;
  stopRecording(); discardVideo();
  currentClip = null;
  song = null; songsOpen = false;
  songs = currentCard in CLIP_CARDS && currentData && canRecordSong() ? songMenu(currentData) : [];
  document.querySelectorAll('#shareMediaSeg [data-media]').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.media === mediaByCard[currentCard])));
  document.querySelectorAll('#shareLengthSeg [data-seconds]').forEach(b =>
    b.setAttribute('aria-pressed', String(Number(b.dataset.seconds) === videoSeconds)));
  if($('#shareVideoNote')) $('#shareVideoNote').hidden = true;
  updateShareActionButtons($('#shareShareBtn'), $('#shareSave'), $('#shareCopy'));
  updateVideoActions();
  // SH4 item 6: an empty Pressings card has nothing worth exporting --
  // disable every action button rather than let the sheet produce a
  // blank image. The Records screen's own Share button is already hidden
  // in this same case (src/profile/records.js), so this is belt-and-
  // suspenders for any other way the sheet could end up open on it.
  const nothingToShare = currentCard === 'pressings' && !(data && data.records && data.records.length);
  [$('#shareShareBtn'), $('#shareSave'), $('#shareCopy')].forEach(b => { b.disabled = nothingToShare; });
  // RF10: the sheet always opens collapsed -- a prior session's "More
  // options" tap shouldn't carry over into the next open.
  $('#shareMoreBody').hidden = true;
  $('#shareMoreToggle').setAttribute('aria-expanded', 'false');
  const overlay = $('#shareOverlay');
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden','false');
  openLayer('share', closeShareSheet, { container: overlay });
  await renderShareCanvas();
}
export function closeShareSheet(){
  stopRecording(); discardVideo();
  stopPreview(); stopPreview = () => {};
  currentClip = null; renderTurn++;   // its canvases are full size, and one still loading isn't wanted
  $('#shareOverlay').classList.remove('open');
  $('#shareOverlay').setAttribute('aria-hidden','true');
}

// convenience wrapper for the player's own Share icon button -- opens the
// Now Playing card, same as before SH1's openPlayerShareSheet did.
export function openPlayerShareSheet(){
  if(!current()) return;
  return openShareSheet({ card:'nowPlaying' });
}

// the wiring layer's one way to know which card's format default to
// write back to on a format-chip tap (S.shareFormatByCard[<card>])
export function shareCurrentCard(){ return currentCard; }
