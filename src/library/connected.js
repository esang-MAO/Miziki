/* ================= connected crate (docs/20_CONNECTED.md) =================
   The artist page's "Connected" shelf: records by artists related to this
   one — its members' own records, bands this artist was in, named
   collaborations, bandmates, artists featured on its tracks, and
   labelmates — from MusicBrainz, via the shared server-side cache
   (migrations 023 and 033, read through MizikiSocial.artistConnections()).
   Phones never call MusicBrainz themselves.

   A switch under the heading picks the view: Albums (the related
   artists' records, the default), Artists (one row per related artist)
   or Labelmates (grouped by label). S.connectedView remembers it.

   Calm by default: with social not configured, the cache empty, or the
   mb-connections edge function still switched off, nothing renders — the
   shelf only appears once there's something real to show. Every name and
   title here comes from MusicBrainz, so it's built with textContent only,
   same rule as tag text (CLAUDE.md, Security). */
import { el } from '../util/dom.js';
import { normKey } from '../util/text.js';
import { S } from '../state.js';
import { queueSave } from '../storage/meta.js';
import { isLibraryArtist, openPersonOrArtist } from './credits.js';
import { coverNow, loadCover } from './catalog-pictures.js';

export const PREVIEW_COUNT = 4;
const ROLE_LABEL = { member: 'Member', band: 'Band', collab: 'Collab', bandmate: 'Bandmate', featured: 'Featured', labelmate: 'Label' };
export const CONNECTED_VIEWS = ['artists', 'albums', 'labelmates'];
const VIEW_LABEL = { artists: 'Artists', albums: 'Albums', labelmates: 'Labelmates' };

// The preview shows one record per related artist before it shows a
// second from any of them, so four rows read as "four people" rather
// than one prolific member's first four albums. Order within an artist
// is kept as the server sent it (oldest first). Pure — tested.
export function connectedPreview(items, limit = PREVIEW_COUNT){
  const byVia = new Map();
  (items || []).forEach(it => {
    if(!byVia.has(it.via_mbid)) byVia.set(it.via_mbid, []);
    byVia.get(it.via_mbid).push(it);
  });
  const queues = [...byVia.values()];
  const out = [];
  for(let round = 0; out.length < limit && queues.some(q => q.length > round); round++){
    for(const q of queues){
      if(out.length >= limit) break;
      if(q[round]) out.push(q[round]);
    }
  }
  return out;
}

// Only ever an https:// link from the server; anything else is dropped
// rather than rendered as a clickable href.
export function safeBuyUrl(u){
  return typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : null;
}

// The title lettered on a plain sleeve, and the record's own cover over it
// once there is one (AP2, docs/82_ARTIST_PORTRAITS.md).
function sleeve(title, mbid){
  const s = el('span','connected-sleeve');
  s.setAttribute('aria-hidden','true');
  s.appendChild(el('span','connected-sleeve-title', title));
  const show = src => {
    if(!src) return;
    const im = el('img','connected-cover');
    im.alt = ''; im.decoding = 'async';
    im.onerror = () => im.remove();
    im.src = src;
    s.appendChild(im);
  };
  const here = coverNow(mbid);
  if(here) show(here);
  else loadCover(mbid, () => s.isConnected).then(src => { if(s.isConnected) show(src); });
  return s;
}

const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

// The items split by view: labelmates have their own view, everyone
// else is in Albums and Artists. Pure — tested.
export function connectedSplit(items){
  const all = items || [];
  return {
    related: all.filter(it => it.role !== 'labelmate'),
    labelmates: all.filter(it => it.role === 'labelmate')
  };
}

// One entry per related artist, in the order the server sent their
// records (closest links first), with how many records each has here and
// the shared-tracks count and buy link from their first. Pure — tested.
export function connectedPeople(items){
  const byVia = new Map();
  (items || []).forEach(it => {
    const p = byVia.get(it.via_mbid);
    if(p){ p.records++; return; }
    byVia.set(it.via_mbid, {
      via_mbid: it.via_mbid, via_name: it.via_name, role: it.role, records: 1,
      shared: it.shared || 0, buy_url: it.buy_url || null,
      label_name: it.label_name || null, label_rank: it.label_rank == null ? null : it.label_rank,
      label_big: !!it.label_big, label_genre: it.label_genre || null
    });
  });
  return [...byVia.values()];
}

// Labelmates grouped by label, the smaller label (rank 0) first. Pure — tested.
export function labelGroups(items){
  const groups = new Map();
  connectedPeople(items).forEach(p => {
    const key = p.label_rank == null ? 9 : p.label_rank;
    if(!groups.has(key)) groups.set(key, { name: p.label_name || 'Label', big: p.label_big, genre: p.label_genre, people: [] });
    groups.get(key).people.push(p);
  });
  return [...groups.entries()].sort((a, b) => a[0] - b[0]).map(e => e[1]);
}

// The view to show: the remembered one when it has anything in it,
// otherwise the first that does. Pure — tested.
export function connectedViewFor(pref, split){
  const has = { albums: split.related.length > 0, artists: split.related.length > 0, labelmates: split.labelmates.length > 0 };
  if(CONNECTED_VIEWS.includes(pref) && has[pref]) return pref;
  return ['albums', 'artists', 'labelmates'].find(v => has[v]) || 'albums';
}

// The second line under an album: who made it, the year, and how many of
// its tracks the page artist is on, when they're on any. Pure — tested.
export function albumSubText(it, pageArtist){
  let t = it.year ? ' · ' + it.year : '';
  if(it.on_tracks > 0 && pageArtist) t += ' · ' + pageArtist + ' on ' + plural(it.on_tracks, 'track', 'tracks');
  return t;
}

// The second line under an artist row. Pure — tested.
export function personSubText(p){
  const recs = plural(p.records, 'record', 'records');
  return p.role !== 'labelmate' && p.shared > 0 ? plural(p.shared, 'track', 'tracks') + ' together · ' + recs : recs;
}

function whoNode(name){
  // the related artist's name links to their own artist page when they're
  // already in this library — otherwise it's plain text
  if(isLibraryArtist(name)){
    const who = el('button','link-btn connected-who', name);
    who.addEventListener('click', () => openPersonOrArtist(name));
    return who;
  }
  return el('span','connected-who', name);
}

function buyLink(url, name){
  const buy = safeBuyUrl(url);
  if(!buy) return null;
  const a = el('a','connected-buy','Buy ↗');
  a.href = buy; a.target = '_blank'; a.rel = 'noopener noreferrer';
  a.setAttribute('aria-label', 'Buy from ' + name + ' (opens in a new tab)');
  return a;
}

function connectedRow(it, pageArtist){
  const row = el('li','connected-row');
  row.appendChild(sleeve(it.title, it.release_group_mbid));

  const text = el('span','connected-text');
  text.appendChild(el('b', null, it.title));
  const sub = el('span','connected-sub');
  sub.appendChild(whoNode(it.via_name));
  const more = albumSubText(it, pageArtist);
  if(more) sub.appendChild(document.createTextNode(more));
  text.appendChild(sub);
  row.appendChild(text);

  row.appendChild(el('span','connected-role', ROLE_LABEL[it.role] || 'Related'));
  const buy = buyLink(it.buy_url, it.via_name);
  if(buy) row.appendChild(buy);
  return row;
}

function personRow(p, onPick){
  const row = el('li','connected-row');
  const btn = el('button','connected-person');
  btn.setAttribute('aria-label', p.via_name + ', ' + personSubText(p) + '. Show their records');
  const face = el('span','artist-photo artist-photo-fallback connected-face','◍');
  face.setAttribute('aria-hidden','true');
  btn.appendChild(face);
  const text = el('span','connected-text');
  text.appendChild(el('b', null, p.via_name));
  text.appendChild(el('span','connected-sub', personSubText(p)));
  btn.appendChild(text);
  btn.addEventListener('click', () => onPick(p));
  row.appendChild(btn);
  row.appendChild(el('span','connected-role', ROLE_LABEL[p.role] || 'Related'));
  const buy = buyLink(p.buy_url, p.via_name);
  if(buy) row.appendChild(buy);
  return row;
}

function renderConnected(section, items, pageArtist){
  const split = connectedSplit(items);
  const views = CONNECTED_VIEWS.filter(v => v === 'labelmates' ? split.labelmates.length > 0 : split.related.length > 0);
  const st = { view: connectedViewFor(S.connectedView, split), who: null, from: null, all: false };

  const draw = () => {
    section.textContent = '';
    const head = el('div','connected-head');
    head.appendChild(el('h3','connected-eyebrow','Connected'));
    section.appendChild(head);

    if(views.length > 1){
      const seg = el('div','seg connected-views');
      seg.setAttribute('role','group');
      seg.setAttribute('aria-label','Show connected');
      views.forEach(v => {
        const b = el('button', null, VIEW_LABEL[v]);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(st.who ? v === st.from : v === st.view));
        b.addEventListener('click', () => {
          st.view = v; st.who = null; st.all = false;
          if(S.connectedView !== v){ S.connectedView = v; queueSave(); }
          draw();
        });
        seg.appendChild(b);
      });
      section.appendChild(seg);
    }

    const list = el('ul','connected-list');
    const pick = p => { st.from = st.view; st.who = p; st.all = true; draw(); };

    if(st.who){
      const back = el('button','link-btn connected-all', st.from === 'labelmates' ? 'All labelmates' : 'All artists');
      back.addEventListener('click', () => { st.view = st.from; st.who = null; st.all = false; draw(); });
      head.appendChild(back);
      section.appendChild(el('p','connected-sub connected-caption', st.who.via_name + '’s records'));
      items.filter(it => it.via_mbid === st.who.via_mbid).forEach(it => list.appendChild(connectedRow(it, pageArtist)));
      section.appendChild(list);
      return;
    }

    if(st.view === 'labelmates'){
      labelGroups(split.labelmates).forEach(g => {
        const cap = el('p','connected-sub connected-caption');
        cap.appendChild(el('b','connected-label', g.name));
        cap.appendChild(document.createTextNode(g.big && g.genre ? ' · ' + g.genre + ' artists only, a big label' : ' · everyone on the label'));
        section.appendChild(cap);
        const gl = el('ul','connected-list');
        g.people.forEach(p => gl.appendChild(personRow(p, pick)));
        section.appendChild(gl);
      });
      return;
    }

    const rows = st.view === 'artists' ? connectedPeople(split.related) : split.related;
    const preview = st.view === 'artists' ? rows.slice(0, PREVIEW_COUNT) : connectedPreview(rows);
    const shown = st.all ? rows : preview;
    shown.forEach(x => list.appendChild(st.view === 'artists' ? personRow(x, pick) : connectedRow(x, pageArtist)));
    section.appendChild(list);

    if(rows.length > preview.length){
      const all = el('button','link-btn connected-all', st.all ? 'Show fewer' : 'See all ' + rows.length);
      all.setAttribute('aria-expanded', String(st.all));
      all.addEventListener('click', () => { st.all = !st.all; draw(); });
      head.appendChild(all);
    }
  };
  draw();
}

// Appends the (initially hidden) shelf to `host` and fills it when the
// cache answers. renderTracks() rebuilds the whole library host on every
// render, so a late answer for a page that's since moved on lands in a
// detached node and is dropped.
export function appendConnectedShelf(host, artist){
  if(typeof MizikiSocial === 'undefined' || !MizikiSocial.status || !MizikiSocial.status().enabled) return;
  if(!MizikiSocial.artistConnections) return;
  const section = el('section','connected');
  section.hidden = true;
  host.appendChild(section);
  MizikiSocial.artistConnections(artist, normKey(artist)).then(res => {
    if(!section.isConnected || !res || !res.ok || !res.items || !res.items.length) return;
    renderConnected(section, res.items, artist);
    section.hidden = false;
  }).catch(() => {});
}
