/* ================= liner notes & credits (CREDITS spec §1) =================
   Read-only presentation of t.details — comments shown as "Notes" only
   when they read like real liner notes (long enough, or multi-line, and
   not a rip-tool signature), with everything else available behind a
   toggle.

   ================= credits that link: person view (CREDITS spec §2) =====
   A lazily-rebuilt index — rebuilt only when tracks change or healDetails
   runs, never per-render — so tapping a name is a map lookup, not a scan. */
import { leadArtistNamed } from './lead-artist.js';
import { S, current } from '../state.js';
import { $, el } from '../util/dom.js';
import { normKey, nameKey } from '../util/text.js';
import { byName, albumTracks } from './model.js';
import { emptyDetails } from './tags/index.js';
import { setQueue } from '../player/queue.js';
import { showRoute } from '../shell/routes.js';
import { songRow } from './view.js';
import { renderThreadPage } from './thread-page.js';
import { renderPersonPage } from './person-page.js';
import { openLayer, afterLayersClosed } from '../shell/nav-stack.js';
import { libGo } from './trail.js';
import { classifyDynamics, albumGainDb, formatGainDb } from '../audio/loudness.js';
import { albumFormatFor } from '../shell/ceremony-timing.js';
import { formatRecordName, formatSpeedText, RPM_45 } from '../record-art/format.js';
import { persistAlbumLinerNote } from '../history/sessions.js';
import { emptyNote, segmented } from '../ui/parts.js';
import { creditPeople, isCredited, labelRecordCount, genreRecordCount, yearRecordCount } from './threads.js';
import { firstGenreValue, titleCaseGenre } from './record-facts.js';
import { appendCreditGroups } from './credit-rows.js';
import { creditReader, eachPersonCredited } from './credit-names.js';
import { roleInSentence } from './credit-roles.js';
import { withoutAdverts } from './comment-adverts.js';
import { socialFeaturesOn } from '../social/social-on.js';
import { stageNameOf, stageNamePending, prefetchStageNames } from './stage-names.js';
import { familyFor, loadFamily, familyPane, findElsewhere } from './family.js';

const COMMENT_JUNK_RE = /^(ripped|encoded|exact audio copy|eac|cuetools|from musicbrainz)/i;
const CREDIT_ROLE_BUCKETS = [['composers','Composer'],['lyricists','Lyricist'],['producers','Producer'],
  ['conductors','Conductor'],['arrangers','Arranger'],['engineers','Engineer'],['mixers','Mixer'],['remixers','Remixer']];

// GC3 (docs/72_GATEFOLD_CREDITS.md): a downloader's advert is never a comment
function splitComments(raw){ return (raw || '').split(/\n\s*\n+/).map(s => withoutAdverts(s.trim())).filter(Boolean); }
function commentQualifies(c){ return !COMMENT_JUNK_RE.test(c.trim()) && (c.length >= 40 || /\n/.test(c)); }

export function trackHasCreditsContent(t){
  const d = t && t.details;
  if(!d) return false;
  if(CREDIT_ROLE_BUCKETS.some(([k]) => (d[k]||[]).length)) return true;
  if((d.performers||[]).length) return true;
  if(d.genre || d.year || d.label || d.catalog || d.isrc) return true;
  if((familyFor(t) || []).length) return true;
  return splitComments(d.comment).length > 0;
}

// exact normKey() match only — same "never auto-merge" principle as the
// duplicate scan (see CREDITS spec §2); if the name is already a library
// artist, that artist view is the more useful destination
// MZF-1 rule 9: an artist with a page is a lead artist (library/lead-artist.js)
function artistExists(name){ return !!leadArtistNamed(name); }
// exported for the artist page's Connected shelf (library/connected.js),
// which links a related artist's name only when they're in this library
export function isLibraryArtist(name){ return artistExists(name); }

// LN1 (docs/55_LIBRARY_NAV.md): a library page, so Back returns to where
// the name was tapped. Anything covering the library (the gatefold, the
// player, the credits sheet) closes first, and the page opens once that
// close has left history. `opts.reopen` runs when Back comes back here
// (the player's artist link reopens the player, a name inside a record
// reopens the record), and `opts.label` is what that Back is called.
// LC1 (docs/64_CREDIT_LINKS.md): a credited legal name opens the artist
// page of the stage name it stands for, when that artist is in the
// library. A lookup still on its way gets a moment to land.
const COVERS_LIBRARY = ['gatefold', 'picture-sleeve', 'player', 'credits'];
const STAGE_WAIT_MS = 1500;
// GC6 (docs/72_GATEFOLD_CREDITS.md): so does an artist's full name.
const artistNamed = name => leadArtistNamed(name) || creditReader().artistFor(name);
export function creditTarget(name){
  const artist = artistNamed(name);
  if(artist) return artist;
  const stage = stageNameOf(name);
  return (stage && artistExists(stage)) ? leadArtistNamed(stage) : name;
}
export function openPersonOrArtist(name, opts = {}){
  const pending = artistNamed(name) ? null : stageNamePending(name);
  if(pending){
    Promise.race([pending, new Promise(r => setTimeout(r, STAGE_WAIT_MS))])
      .then(() => openPersonOrArtistNow(creditTarget(name), opts));
    return;
  }
  openPersonOrArtistNow(creditTarget(name), opts);
}
// GC8 (docs/72_GATEFOLD_CREDITS.md): a name in the credits opens their own
// page, the albums and songs that credit them, an artist of yours too. That
// page's Artist page pill goes on to the artist's (artistPageFor()).
export function openPerson(name, opts = {}){
  if(isCredited(name)) openPersonOrArtistNow(name, opts, true);
  else openPersonOrArtist(name, opts);
}
export function artistPageFor(name){
  const to = creditTarget(name);
  return artistExists(to) ? to : null;
}
function openPersonOrArtistNow(name, opts, asPerson = false){
  afterLayersClosed(COVERS_LIBRARY, () => {
    $('#librarySearch').value = '';
    showRoute('library');
    libGo(v => {
      if(!asPerson && artistExists(name)){
        v.mode = 'artists'; v.group = name; v.artistAlbum = null; v.playlist = null; v.picking = false; v.person = null;
      } else {
        if(v.mode !== 'person') v.personReturn = {mode:v.mode, group:v.group, artistAlbum:v.artistAlbum, playlist:v.playlist};
        v.mode = 'person'; v.person = name; v.threadKind = 'person'; v.group = null; v.playlist = null; v.picking = false;
      }
    }, opts);
  });
}

// TH2 (docs/71_THREADS.md): a label's, a genre's or a year's own page,
// the same page a person gets (library/thread-page.js). `name` is what the
// page is called and how it's looked up: "Tidewater", "Highlife", "2016".
export function openThread(kind, name, opts = {}){
  if(kind === 'person'){ openPerson(name, opts); return; }
  afterLayersClosed(COVERS_LIBRARY, () => {
    $('#librarySearch').value = '';
    showRoute('library');
    libGo(v => {
      if(v.mode !== 'person') v.personReturn = {mode:v.mode, group:v.group, artistAlbum:v.artistAlbum, playlist:v.playlist};
      v.mode = 'person'; v.person = String(name); v.threadKind = kind; v.group = null; v.playlist = null; v.picking = false;
    }, opts);
  });
}

function creditLinkButton(name){
  const b = el('button','credit-link', name);
  b.addEventListener('click', () => openPerson(name));
  return b;
}
function creditNamesCell(names){
  const span = el('span','credit-names');
  names.forEach((n, i) => { if(i) span.appendChild(document.createTextNode(', ')); span.appendChild(creditLinkButton(n)); });
  prefetchStageNames(names, artistNamed);   // LC1: names stay as credited; only where a tap goes changes
  return span;
}
export function creditRow(label, names){
  const row = el('div','credit-row');
  row.appendChild(el('span','credit-role', label));
  row.appendChild(creditNamesCell(names));
  return row;
}

// TH7: the Family tab, once the shared cache has answered for this song.
// Until then there's no tab; when the answer comes and what was drawn for
// this song is still showing, the credits are drawn again with it.
function familyTab(t){
  const items = familyFor(t);
  return items ? familyPane(t, items, { play: i => setQueue([i], 0, true), find: findElsewhere }) : null;
}
function redrawWithFamily(t, host, shown){
  if(familyFor(t)) return;
  loadFamily(t).then(got => {
    if(got && got.length && shown && typeof host.contains === 'function' && host.contains(shown)) renderCreditsSheet(t, host);
  });
}

// Exported so the desktop side panel's "Credits" tab can target this at
// #playerSideBody instead of the phone overlay's #creditsBody — same
// render, just a different host.
// host defaults to the phone sheet's own element, unchanged for that call
// site (openCreditsSheet() below). The "#creditsTitle text" line that used
// to live here moved to openCreditsSheet() instead — it's overlay-sheet
// chrome, not part of "build credits content for this track," and the
// side panel has its own "Credits" tab label for the same job. A falsy t
// (never possible from the existing #trackInfoBtn call site, which is
// only ever shown once a track with real credits content is loaded, but
// reachable from the side panel before anything has ever played) renders
// a plain fallback instead of throwing.
// TH6 (docs/71_THREADS.md): People, Notes and Details as three tabs, and
// TH7's Family when MusicBrainz lists the song's samples or covers.
// People groups the song's names by what they did (library/threads.js's
// creditPeople()), each a row to tap with a count of your other records
// they're on; Details' label, genre and year open their own pages. A tab
// with nothing in it isn't offered, and a single tab shows no tab row.
let creditsTab = 'people';
// Where Back from a page opened here goes, when the sheet was opened over
// something that isn't the library (GC9): gives openPerson()'s `opts`.
const noReturn = () => ({});
let creditsReturn = noReturn;

function notesPane(d){
  const comments = splitComments(d.comment);
  if(!comments.length) return null;
  const section = el('div','credit-section');
  const qualifying = comments.filter(commentQualifies);
  const notesList = el('div');
  let showingAll = !qualifying.length;
  const renderNotes = () => {
    notesList.innerHTML = '';
    (showingAll ? comments : qualifying).forEach(c => notesList.appendChild(el('p','credit-note', c)));
  };
  renderNotes();
  section.appendChild(notesList);
  if(qualifying.length && qualifying.length < comments.length){
    const toggle = el('button','credit-toggle', 'Show all comments');
    toggle.addEventListener('click', () => {
      showingAll = !showingAll;
      toggle.textContent = showingAll ? 'Show fewer comments' : 'Show all comments';
      renderNotes();
    });
    section.appendChild(toggle);
  }
  return section;
}

function peoplePane(groups){
  if(!groups.length) return null;
  const section = el('div','credit-section');
  appendCreditGroups(section, groups, { open: name => openPerson(name, creditsReturn()) });
  prefetchStageNames(groups.flatMap(g => g.people.map(p => p.name)), artistNamed);
  return section;
}

function threadChip(kind, name, count){
  const text = name + (count > 1 ? ' \u00b7 ' + count : '');
  if(count < 2) return el('span', 'credit-chip', text);
  const b = el('button', 'credit-chip', text);
  b.type = 'button';
  b.setAttribute('aria-label', name + ', ' + count + ' of your records');
  b.addEventListener('click', () => openThread(kind, name, creditsReturn()));
  return b;
}

function detailsPane(d){
  const genre = firstGenreValue(d.genre) ? titleCaseGenre(firstGenreValue(d.genre)) : '';
  const chips = [];
  if(d.label) chips.push(threadChip('label', d.label, labelRecordCount(d.label)));
  if(genre) chips.push(threadChip('genre', genre, genreRecordCount(genre)));
  if(d.year) chips.push(threadChip('year', String(d.year), yearRecordCount(d.year)));
  const rows = [];
  if(d.genre && d.genre !== genre) rows.push(['Genre', d.genre]);
  if(d.catalog) rows.push(['Catalog #', d.catalog]);
  if(d.isrc) rows.push(['ISRC', d.isrc]);
  if(!chips.length && !rows.length) return null;
  const section = el('div','credit-section');
  if(chips.length){
    const row = el('div', 'credit-chips');
    chips.forEach(c => row.appendChild(c));
    section.appendChild(row);
  }
  rows.forEach(([label, val]) => {
    const row = el('div','credit-row');
    row.appendChild(el('span','credit-role', label));
    row.appendChild(el('span','credit-names', val));
    section.appendChild(row);
  });
  return section;
}

// Exported so the desktop side panel's "Credits" tab can target this at
// #playerSideBody instead of the phone overlay's #creditsBody -- same
// render, just a different host. A falsy t (reachable from the side panel
// before anything has ever played) renders a plain fallback.
export function renderCreditsSheet(t, host){
  host = host || $('#creditsBody'); host.innerHTML = '';
  if(!t){ host.appendChild(el('p','note','Nothing is playing.')); return; }
  const d = t.details || emptyDetails();
  const panes = [
    ['people', 'People', peoplePane(creditPeople(S.tracks.indexOf(t)))],
    ['notes', 'Notes', notesPane(d)],
    ['details', 'Details', detailsPane(d)],
    ['family', 'Family', familyTab(t)],
  ].filter(p => p[2]);
  if(!panes.length){
    // UN5 point 1: emptyNote() only for the desktop side panel's own
    // "Credits" tab (player-side-panel.js) -- the phone's #creditsOverlay
    // sheet shares this same render function but keeps its plain fallback.
    if(host.id === 'playerSideBody') host.appendChild(emptyNote({ head: 'No credits.', sub: "These files don't carry any." }));
    else host.appendChild(el('p','note','No notes or credits found in this file.'));
    redrawWithFamily(t, host, host.lastChild);
    return;
  }
  const tab = panes.some(p => p[0] === creditsTab) ? creditsTab : panes[0][0];
  if(panes.length > 1){
    host.appendChild(segmented(panes.map(([value, label]) => ({value, label})), tab, v => {
      creditsTab = v;
      renderCreditsSheet(t, host);
    }));
  }
  host.appendChild(panes.find(p => p[0] === tab)[2]);
  redrawWithFamily(t, host, host.lastChild);
}

export function openCreditsSheet(t, returnTo = noReturn){
  creditsReturn = returnTo;
  $('#creditsTitle').textContent = t.tags.title;
  renderCreditsSheet(t);
  const overlay = $('#creditsOverlay');
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden','false');
  openLayer('credits', closeCreditsSheet, { container: overlay });
}
export function closeCreditsSheet(){
  creditsReturn = noReturn;
  $('#creditsOverlay').classList.remove('open');
  $('#creditsOverlay').setAttribute('aria-hidden','true');
}

export function updateCreditsButtonForCurrent(){
  const t = current();
  $('#trackInfoBtn').style.display = (t && trackHasCreditsContent(t)) ? '' : 'none';
}

// GF7 (docs/29_GATEFOLD.md): the longest-qualifying file comment -- what
// albumLinerNotes() always returned before the override existed, and
// still the fallback once a tombstone (revert) removes the override.
function fileLinerNotes(albumId){
  let best = '';
  albumTracks(albumId).forEach(i => {
    const d = S.tracks[i].details;
    if(!d) return;
    splitComments(d.comment).filter(commentQualifies).forEach(c => { if(c.length > best.length) best = c; });
  });
  return best;
}

// GF7: every reader (gatefold, desktop side panel, picture sleeve) goes
// through this one function -- S.albumLinerNote's override, keyed by
// albumKey() the same way S.albumFormat is, wins when present;
// otherwise the pick above. A tombstoned (reverted) key is absent from
// the map entirely (sync/merge.js's mergeKeyedLastWriteWins drops it), so
// there's no separate "tombstone" branch to check here.
export function albumLinerNotes(albumId){
  const override = S.albumLinerNote && S.albumLinerNote[albumId];
  return override != null ? override : fileLinerNotes(albumId);
}

// GF7: is today's text yours, or the file's own pick? Drives the "· yours"
// label and the edit sheet's Save/"Use the notes from the files" state.
export function albumLinerNoteIsOverride(albumId){
  return !!(S.albumLinerNote && S.albumLinerNote[albumId] != null);
}

// GF7: the file pick plus which track's comment it came from, for the
// edit sheet's "From the files" disclosure -- always the file's own text,
// regardless of whether an override is currently active. t.id is
// '<filename>|<size>|<lastModified>' (library/import.js), so its first
// segment is the original file name the design calls for.
export function albumLinerNotesSource(albumId){
  let best = '', track = null;
  albumTracks(albumId).forEach(i => {
    const d = S.tracks[i].details;
    if(!d) return;
    splitComments(d.comment).filter(commentQualifies).forEach(c => {
      if(c.length > best.length){ best = c; track = S.tracks[i]; }
    });
  });
  return best ? { text: best, fileName: track.id.split('|')[0] } : null;
}

const LINER_NOTE_MAX = 4000;
// GF7: trims and caps to a generous length, same shape the design doc
// calls for; '' (empty after trim) is treated as "nothing typed," not a
// zero-length override, so it reverts rather than saving an empty claim.
export function setAlbumLinerNoteOverride(albumId, text){
  const trimmed = String(text || '').trim().slice(0, LINER_NOTE_MAX);
  if(!trimmed){ clearAlbumLinerNoteOverride(albumId); return; }
  S.albumLinerNote[albumId] = trimmed;
  persistAlbumLinerNote(albumId);
}
export function clearAlbumLinerNoteOverride(albumId){
  if(!(albumId in S.albumLinerNote)) return;
  delete S.albumLinerNote[albumId];
  persistAlbumLinerNote(albumId);
}

// D6 (docs/DESKTOP_LAYOUT.md): the desktop side panel's own "Liner notes"
// tab — the one new render function this step adds, since albumLinerNotes()
// above was always a pure data accessor (a string), never something with
// a render counterpart of its own on the phone (the gatefold's left panel,
// src/gatefold/view.js, folds the same string into a bigger block alongside
// the credit roll and social controls — not reusable here, since this tab
// is deliberately just the notes, per the doc's own three-tab split). A
// falsy album (reachable before anything has ever played) gets the exact
// same "no notes" copy the gatefold's own minimal-note fallback uses, for
// the same reason: no notes and no album are both "nothing to show here."
// AU10 (docs/16_AUDIO.md §5): "the format under the title in the liner
// notes (12″ EP · 45 RPM)" -- only ever shown for a 45 (a 33⅓ LP is the
// unremarkable default, the same restraint crate/model.js's own
// catalogLineFor()/crate45ChipFor() already apply).
function albumFormatLine(albumId){
  const idx = albumTracks(albumId);
  if(!idx.length) return '';
  const override = (S.albumFormat && S.albumFormat[albumId]) || 'auto';
  const format = albumFormatFor(idx, S.tracks, override);
  return format.speed === RPM_45 ? (formatRecordName(format) + ' · ' + formatSpeedText(format.speed) + ' RPM') : '';
}

export function renderLinerNotes(host, albumId){
  host.innerHTML = '';
  const fmtLine = albumId != null ? albumFormatLine(albumId) : '';
  if(fmtLine) host.appendChild(el('p','credit-format-line', fmtLine));
  const text = albumId != null ? albumLinerNotes(albumId) : '';
  // UN5 point 1: this tab has no phone call site -- it's the desktop side
  // panel's own "Liner notes" tab (player-side-panel.js) -- so its one
  // empty state can move onto emptyNote() unconditionally, no action.
  host.appendChild(text ? el('p','credit-note', text) : emptyNote({ head: 'No liner notes.', sub: "These files don't carry any." }));
  const note = albumId != null ? albumDynamicsNote(albumId) : null;
  if(note) host.appendChild(buildDynamicsNoteEl(note));
}

// AU5 (docs/16_AUDIO.md §4, "Dynamics note"): the album's own worst finding
// across its tracks — clipping anywhere on the record wins outright
// (it's the worst thing a mastering pass can do, regardless of how the
// rest of the album measures), otherwise the lowest (most compressed)
// peak-to-loudness ratio among its tracks. null when nothing on the album
// has been measured yet (a library imported before AU5, not yet healed —
// see library/thumbs.js's healAnalysis()) — renderLinerNotes() shows
// nothing rather than a guess. Informational only: this never ranks,
// sorts or changes a pressing tier (CREDITS/SEALED's own tiers stay
// exactly what they always were).
export function albumDynamicsNote(albumId){
  const entries = albumTracks(albumId).map(i => S.tracks[i]).filter(t => t && t.details);
  const measured = entries.filter(t => t.details.loudness && t.details.loudness.measured);
  if(!measured.length) return null;
  const clipRuns = measured.reduce((sum, t) => sum + (t.details.loudness.clipRuns || 0), 0);
  const plrs = measured.map(t => t.details.loudness.plr).filter(p => typeof p === 'number' && isFinite(p));
  const plr = plrs.length ? Math.min(...plrs) : null;
  const dyn = classifyDynamics({clipRuns, plr});
  const gainDb = albumGainDb(entries.map(t => ({details: t.details, duration: t.duration})));
  return {label: dyn.label, sentence: dyn.sentence, gainText: formatGainDb('album gain', gainDb)};
}

const DYNAMICS_METER_PCT = {'Dynamic': 100, 'Compressed': 55, 'Clipped master': 25};
// Exported (GF1, docs/29_GATEFOLD.md point 3) so the gatefold's own inside-
// left panel can show THE MASTER block too, reusing this builder rather
// than a second copy -- same precedent as buildGatefoldLeftPanel's own
// export for the picture sleeve.
export function buildDynamicsNoteEl(note){
  const wrap = el('div', 'dynamics-note');
  const head = el('div', 'dynamics-head');
  head.appendChild(el('span', 'dynamics-label', note.label));
  if(note.gainText) head.appendChild(el('span', 'dynamics-gain', note.gainText));
  wrap.appendChild(head);
  const meter = el('div', 'dynamics-meter');
  const fill = el('span', '', '');
  fill.style.width = (DYNAMICS_METER_PCT[note.label] || 0) + '%';
  meter.appendChild(fill);
  wrap.appendChild(meter);
  wrap.appendChild(el('p', 'dynamics-sentence', note.sentence));
  return wrap;
}

// de-duplicated by role + normKey(name) across every track on the album
export function albumCreditRoll(albumId){
  const read = creditReader();   // GC1: a combined credit is each of its people
  const seen = new Set(), byRole = new Map();
  const addCredit = (label, name) => {
    const key = label + '|' + nameKey(name);
    if(!nameKey(name) || seen.has(key)) return;
    seen.add(key);
    if(!byRole.has(label)) byRole.set(label, []);
    byRole.get(label).push(name);
  };
  albumTracks(albumId).forEach(i => {
    eachPersonCredited(S.tracks[i].details, read, (name, role) => addCredit(role, name));
  });
  return byRole;
}

// RF23 (docs/12_REFINE.md, "credits across friends") — the flat,
// normalized-name wire shape src/miziki-social.js's buildItems() sends as
// a crate item's own `credits` field, straight off albumCreditRoll()'s
// Map<role, name[]> (the same de-duplication, role labels and name
// casing renderPersonView()'s own byRole grouping already uses — so a
// server-side "3 friends have records [person] [role]" match lines up
// with the exact role section this device would group that same credit
// under). Normalizing the name here, not server-side, keeps the match
// rule (normKey()) in the one place the rest of the credits code already
// trusts it.
export function albumCreditPairs(albumId){
  const pairs = [];
  albumCreditRoll(albumId).forEach((names, role) => {
    names.forEach(name => { const n = normKey(name); if(n) pairs.push({ name: n, role }); });
  });
  return pairs;
}

let peopleIndex = new Map();
export const PERSON_ROLE_KEYS = CREDIT_ROLE_BUCKETS.map(([k]) => k);

export function rebuildPeopleIndex(){
  peopleIndex = new Map();
  const read = creditReader();
  const addPerson = (name, role, trackIdx) => {
    const n = (name || '').trim(); if(!n) return;
    const key = nameKey(n); if(!key) return;
    if(!peopleIndex.has(key)) peopleIndex.set(key, {name:n, entries:[]});
    peopleIndex.get(key).entries.push({trackIdx, role});
  };
  S.tracks.forEach((t, i) => {
    eachPersonCredited(t.details, read, (name, role) => addPerson(name, role, i));
  });
}

// named accessor rather than exporting the Map itself — keeps peopleIndex
// private to this module (search.js is the one other caller, for the
// "People" result group)
export function personEntryFor(name){ return peopleIndex.get(nameKey(name)); }

// RF23 (docs/12_REFINE.md, "credits across friends") — the person view's
// own "N friends have records [person] [role]" line, one per role
// section (the same granularity release_credits/credit_friends() are
// keyed by), signed in only. Appended into `section` asynchronously —
// renderPersonView() itself stays synchronous, so this never delays
// showing the tracklist, and a stale response landing after the person
// view has moved on just writes into a now-detached node, harmlessly.
function appendCreditFriendsLine(section, name, role){
  if(typeof MizikiSocial === 'undefined' || !MizikiSocial.status || MizikiSocial.status().auth !== 'ready') return;
  if(!socialFeaturesOn()) return;   // SO1 (docs/52_SOCIAL_OFF.md)
  const holder = el('div','credit-friends');
  section.appendChild(holder);
  MizikiSocial.creditFriends(normKey(name), role).then(res => {
    if(!res.ok || !res.items.length) return;
    const byFriend = new Map();
    res.items.forEach(it => {
      if(!byFriend.has(it.user_id)) byFriend.set(it.user_id, { handle: it.handle, name: it.display_name || it.handle, releases: [] });
      byFriend.get(it.user_id).releases.push(it.title);
    });
    const friends = [...byFriend.values()];
    const n = friends.length;
    const btn = el('button','link-btn credit-friends-btn',
      n + (n === 1 ? ' friend has' : ' friends have') + ' records ' + name + ' ' + roleInSentence(role));
    const list = el('ul','credit-friends-list'); list.hidden = true;
    friends.sort((a,b) => byName(a.name, b.name)).forEach(f => {
      const li = el('li');
      const link = el('button','link-btn', f.name + (f.releases.length > 1 ? ' (' + f.releases.length + ')' : ''));
      // TR2 (docs/19_PLAYER.md): friend-store.js is real weight the
      // credits screen itself never needs until one of these links is
      // actually tapped.
      link.addEventListener('click', async () => {
        const { openFriendStore } = await import('../social/screens/friend-store.js');
        openFriendStore(f.handle);
      });
      li.appendChild(link);
      list.appendChild(li);
    });
    btn.addEventListener('click', () => { list.hidden = !list.hidden; });
    holder.appendChild(btn);
    holder.appendChild(list);
  }).catch(()=>{});
}

// A song's row on a person's page: the album's own track number, and what
// they did on it in place of the artist, which the album row above gives.
function creditedSongRow(i, queue, {track, sub}){
  return songRow(i, queue, 0, li => {
    li.querySelector('.t-idx').textContent = track ? String(track).padStart(2, '0') : '\u2013';
    li.querySelector('.t-art').remove();
    const line = li.querySelector('.t-name em');
    if(sub) line.textContent = sub; else line.remove();
  });
}

// A person's page (GC8, person-page.js), or a label's, a genre's or a
// year's (TH2, docs/71_THREADS.md). `opts` (from library/view.js):
// thumbFor(albumId, idx) and openRecord(row, rows), so this file needs
// nothing more from view.js.
export function renderPersonView(host, name, kind = 'person', opts = {}){
  const deps = { setQueue, openRecord: opts.openRecord || (() => {}), thumbFor: opts.thumbFor || (() => '') };
  const shown = (kind || 'person') !== 'person'
    ? renderThreadPage(host, kind, name, {...deps, openName: n => openPersonOrArtist(n)})
    : renderPersonPage(host, name, {...deps, songRow: creditedSongRow, openName: n => openPerson(n),
      // RF23's "N friends have records [person] [role]" line, one per role
      afterPerson: (h, page) => {
        if(!page.roles.length) return;
        const section = el('div', 'credit-section');
        h.appendChild(section);
        page.roles.forEach(r => appendCreditFriendsLine(section, page.title, r.role));
      },
    });
  if(!shown) host.appendChild(el('p','note','No credits found for \u201c' + name + '\u201d.'));
}
