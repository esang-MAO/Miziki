export function normKey(s){
  return (s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g,'')
    .replace(/[^a-z0-9]+/g,' ').trim();
}

// normKey(), except that a name with no Latin letters or digits (雨の音, ÷)
// keeps its own characters instead of coming out blank, so two such names
// are never taken for the same one. '|' is left out because saved keys use
// it to join their parts.
export function nameKey(s){
  return normKey(s) || (s || '').normalize('NFKC').toLowerCase().replace(/[|\s]+/g, ' ').trim();
}

// What search compares: every letter and digit of any alphabet, without
// accents. Symbols count only in a name made of nothing else.
export function searchKey(s){
  const flat = (s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  return flat.replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim() || flat.replace(/\s+/g, ' ').trim();
}

// Seconds -> "m:ss" (floored, zero-padded). The one time display every
// scrubber/duration/mini-player readout and now-playing share card uses.
export function fmt(s){ s = Math.max(0, Math.floor(s)); return Math.floor(s/60) + ':' + String(s%60).padStart(2,'0'); }

// AC2 (docs/39_ACCESSIBILITY.md): a seek slider's own spoken value --
// "1:23 of 4:05" -- instead of the raw 0-1000 range value VoiceOver would
// otherwise read. Pure so it's unit-testable on its own.
export function scrubValueText(pos, dur){ return fmt(pos) + ' of ' + fmt(dur); }

// AC2: whether player/transport.js's load() own "now playing" announcement
// should actually say anything -- true only for a genuinely different
// track object, never a reload of the one already playing. Pure so the
// "same track -> no announcement" rule has something testable to pin
// down, without reaching through load()'s own DOM/gesture-timing
// machinery (rule 9).
export function shouldAnnounceNewTrack(prevTrack, newTrack){
  return !!newTrack && prevTrack !== newTrack;
}

// "N <one>"/"N <many>" — the one count pluralizer the profile's top-album/
// top-song lines and the crate share card use.
export const fmtCount = (n, one, many) => n + ' ' + (n === 1 ? one : many);

// How long ago, from a length of time in ms: "just now", "3 mins ago",
// "1 day ago". The "ago" is part of it, so a caller never adds its own.
export function timeAgo(ms){
  const s = Math.max(0, Math.round(ms / 1000));
  if(s < 60) return 'just now';
  const m = Math.round(s / 60);
  if(m < 60) return fmtCount(m, 'min', 'mins') + ' ago';
  const h = Math.round(m / 60);
  if(h < 24) return fmtCount(h, 'hour', 'hours') + ' ago';
  return fmtCount(Math.round(h / 24), 'day', 'days') + ' ago';
}

// Bytes -> "N.N MB"/etc, used by both the library size line (library/delete.js)
// and the storage-usage line (storage/usage.js) -- kept here, not in either
// of those, so a leaf module can supply both without pulling one into the
// other's import graph (BD5, docs/38_BEFORE_THE_DOMAIN.md).
export function formatBytes(n){
  if(!n) return '0 MB';
  const units = ['B','KB','MB','GB','TB'];
  let i = 0;
  while(n >= 1024 && i < units.length - 1){ n /= 1024; i++; }
  return n.toFixed(i === 0 ? 0 : 1) + ' ' + units[i];
}
