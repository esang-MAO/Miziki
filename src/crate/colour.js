/* ================= crate: colour order =================
   CL6 (docs/68_CRATE_IDEAS.md): the one background pass that samples each
   record's cover for the crate's Colour order. It runs when the crate is
   drawn in Colour with any record not sampled yet (a whole library the
   first time, then just new records), one cover at a time with a pause
   between, and keeps what it finds in the device-only `crateColours` meta
   key: {h,s,l} from ui/art-color.js's shareDominantColor(), or 0 for a
   cover with no real colour (or no cover). crate/sort-menu.js listens for
   progress (the sort row's count) and for the end (redraw once). */
import { S } from '../state.js';
import { meta } from '../storage/repo.js';
import { loadImageEl, shareDominantColor } from '../ui/art-color.js';
import { crateArtSampleURL } from './tiers.js';

const SAVE_EVERY = 25;
let loaded = null, running = false;
let listeners = { progress: null, done: null };

export function setCrateColourListeners(l){ listeners = Object.assign({}, listeners, l); }

export function loadCrateColours(){
  if(!loaded){
    loaded = meta.get('crateColours').then(saved => {
      S.crateColours = Object.assign({}, saved || {}, S.crateColours || {});
    }, () => { S.crateColours = S.crateColours || {}; });
  }
  return loaded;
}

async function sampleCover(albumId){
  const url = await crateArtSampleURL(albumId);
  if(!url) return 0;
  try{
    const dom = shareDominantColor(await loadImageEl(url));
    return dom ? { h: Math.round(dom.h), s: Math.round(dom.s * 100) / 100, l: Math.round(dom.l * 100) / 100 } : 0;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// albumIds: every record the colour crate shows. Resolves once the pass is
// over; a second call while one is running does nothing.
export async function runCrateColourPass(albumIds){
  if(running) return;
  running = true;
  try{
    const firstLoad = !S.crateColours;
    await loadCrateColours();
    const todo = albumIds.filter(id => !(id in S.crateColours));
    for(let n = 0; n < todo.length; n++){
      let c = 0;
      try{ c = await sampleCover(todo[n]); }catch(_e){ c = 0; } // unreadable art counts as no colour
      S.crateColours[todo[n]] = c;
      if(listeners.progress) listeners.progress(n + 1, todo.length);
      if((n + 1) % SAVE_EVERY === 0) await meta.put('crateColours', S.crateColours);
      await new Promise(r => setTimeout(r, 0));
    }
    if(todo.length) await meta.put('crateColours', S.crateColours);
    if((firstLoad || todo.length) && listeners.done) listeners.done();
  } finally {
    running = false;
  }
}
