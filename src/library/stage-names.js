/* ================= credit links to stage names (docs/64_CREDIT_LINKS.md, LC1) =====
   A record's credits often carry a legal name where the library knows the
   artist by their stage name. MusicBrainz lists legal names as aliases, so
   the shared server cache (migration 035, read through
   MizikiSocial.stageNames()) answers "whose legal name is this?" and a
   credit can open that artist's page.

   Names are asked about when credits are drawn, at most once a session
   each, and only names that aren't already a library artist. A tap uses
   whatever is known by then, waiting briefly for an answer still on its
   way. Nothing is saved on the device. No imports beyond normKey, so the
   credits module can depend on this without a cycle. */
import { normKey } from '../util/text.js';

const known = new Map();     // normKey -> stage name, or null for none
const pending = new Map();   // normKey -> promise of the batch asking for it
const BATCH = 10;

function social(){
  return (typeof MizikiSocial !== 'undefined' && MizikiSocial && typeof MizikiSocial.stageNames === 'function') ? MizikiSocial : null;
}

// The stage name a credited name stands for, or null when none is known.
export function stageNameOf(name){
  return known.get(normKey(name)) || null;
}

// The lookup still on its way for this name, or null.
export function stageNamePending(name){
  return pending.get(normKey(name)) || null;
}

// Asks about every name in `names` not yet asked this session and for
// which `isArtist(name)` is false, BATCH at a time. Resolves when done;
// never rejects.
export function prefetchStageNames(names, isArtist){
  const api = social();
  if(!api) return Promise.resolve();
  const want = [];
  const seen = new Set();
  for(const name of names || []){
    const norm = normKey(name);
    if(!norm || seen.has(norm) || known.has(norm) || pending.has(norm)) continue;
    if(isArtist && isArtist(name)) continue;
    seen.add(norm);
    want.push({ name: String(name), norm });
  }
  const runs = [];
  for(let i = 0; i < want.length; i += BATCH){
    const batch = want.slice(i, i + BATCH);
    const run = Promise.resolve()
      .then(() => api.stageNames(batch))
      .then(res => {
        const byNorm = new Map(((res && res.ok && res.items) || []).map(r => [r.name_norm, r]));
        batch.forEach(({ norm }) => {
          const r = byNorm.get(norm);
          known.set(norm, (r && (r.status === 'fresh' || r.status === 'stale') && r.artist_name) ? String(r.artist_name) : null);
        });
      })
      .catch(() => { batch.forEach(({ norm }) => known.set(norm, null)); })
      .finally(() => { batch.forEach(({ norm }) => pending.delete(norm)); });
    batch.forEach(({ norm }) => pending.set(norm, run));
    runs.push(run);
  }
  return Promise.all(runs).then(() => {});
}

// For tests.
export function _resetStageNames(){ known.clear(); pending.clear(); }
