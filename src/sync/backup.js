/* ================= account backup: sync engine =================
   Wires the server table (public.library_backup, migration 005), the pure
   merge logic (backup-doc.js/merge.js), and the Supabase Storage buckets
   for custom-cover and profile-picture/avatar backup (migration 006) into
   the running app. Nothing
   here runs unless the user is signed in; with social config empty (or
   signed out), every exported function here is a safe no-op, same as the
   rest of the social layer (see CLAUDE.md's "Social config" note).

   Never imports library/view.js, record-art/looks.js or storage/meta.js
   — all three reach the exact same circularly-connected hub (library/
   view.js's own seven circular pairs; record-art/looks.js and storage/
   meta.js both reach it transitively, the former through history/
   sessions.js -> library/thumbs.js -> library/edit.js, the latter
   through player/background.js -> player/transport.js). A UI refresh
   need goes through the small onBackup('applied', ...) event instead —
   see applyMerged()'s own note below — and a meta-store write that would
   otherwise go through storage/meta.js's queueSave()/saveMeta() calls
   meta.put() directly on the already-imported, leaf storage/repo.js
   instead (see queueAvatarUpload()'s own comment).

   Reuses the Supabase client the social layer already creates
   (MizikiSocial.getClient()) rather than opening a second one — a second
   client would mean two separate auth sessions/token refreshes racing
   each other for no reason.

   Never on the iOS tap-to-play path (rule 9, CLAUDE.md): every function
   below either runs on a timer, in response to a background/foreground
   transition, or after an already-asynchronous storage write — none of
   it is reachable from play()/pause()/seek(), and nothing here is ever
   awaited by playback code. */
import { S, touchBackupField, touchBackupKey } from '../state.js';
import { meta, overlays as overlaysRepo, artwork as artworkRepo, profile as profileRepo, achievements as achievementsRepo, collection as collectionRepo } from '../storage/repo.js';
import { serializePrefs, parsePrefs, rememberUnknownPrefsKeys, shareStyleFrom } from '../storage/prefs.js';
import { DEFAULT_PREFS } from '../storage/default-prefs.js';
import { trackIdentityKey, albumKey } from '../record-art/tiers.js';
import { cleanAlbumSplits } from '../library/album-splits.js';
import { cleanAlbumEditions } from '../library/editions.js';
import { idxOf } from '../library/model.js';
import { toDoc, fromDocs, resolveIdentityKey, SCHEMA_VERSION, canonicalStringify } from './backup-doc.js';
// RF16 (docs/12_REFINE.md): maxSeqAcross() is a leaf pure function, the
// same safe-to-import-directly shape as crate/tiers.js/sundown/rhythm.js
// below — merge.js itself has no imports at all.
import { maxSeqAcross } from './merge.js';
// crate/tiers.js is a leaf (only S, sleep, albumKey, artwork) — safe to
// import directly, unlike library/view.js or record-art/looks.js (see
// applyMerged()'s own note below for why those two stay out).
import { deleteCrateArtTiers, buildCrateTier } from '../crate/tiers.js';
import { prepareCoverUpload, prepareAvatarUpload, sha256Hex } from './images.js';
import { socialFeaturesOn } from '../social/social-on.js';
// sundown/rhythm.js is a leaf (no imports at all) -- the same safe-to-
// import-directly shape as crate/tiers.js above, for the exact same reason.
import {
  RHYTHM_MIN_PLAYS, RHYTHM_WINDOW_DAYS, computeRhythmShares, rhythmVerdictLabel, windowedPhaseCounts,
} from '../sundown/rhythm.js';

const BACKUP_DEBOUNCE_MS = 30000;
const BACKOFF = [15000, 30000, 60000, 120000, 300000];
const SCHEMA_TABLE = 'library_backup';

const B = {
  timer: null, backoffIdx: 0, syncing: false, again: false, againPull: false,
  status: { backedUp: false, lastSyncedAt: null, waiting: false, lastError: null, newerVersionSeen: false },
  listeners: {},
  // pending cross-device entries this device couldn't resolve to a local
  // track yet (B2's own "doesn't exist locally yet" list, applied) — kept
  // in memory and mirrored to meta so a restart doesn't lose them
  pending: { overlays: {}, playlistItems: [], albumOrderItems: [], covers: {} },
  // Hashes this device has already confirmed uploaded this install, so an
  // unchanged cover/avatar isn't re-uploaded every single sync cycle once
  // online — keyed 'bucket:hash', persisted to meta so a restart doesn't
  // forget and immediately re-upload everything once online again.
  uploadedHashes: null,
  // RF18 (docs/12_REFINE.md): this account's other devices' own last-known
  // {updatedAt, row} per device_id — see fetchRemoteRows()'s own comment.
  rowCache: null,
};

function emit(evt, payload){
  (B.listeners[evt] || []).slice().forEach(fn => { try{ fn(payload); }catch(_e){ /* listener bugs must not break sync */ } });
}
// Like emit(), but awaits whatever every listener returns before resolving
// — used only where the caller's own next step depends on a listener's
// work actually finishing (applyMerged()'s 'reset' branch below, RF1: it
// must not adopt the remote historyClearedAt stamp until main.js's
// resetLocalHistory() call has actually zeroed and persisted this
// device's counters, or a reload in between would read the old ones
// straight back out of meta).
async function emitAwait(evt, payload){
  const fns = (B.listeners[evt] || []).slice();
  await Promise.all(fns.map(fn => Promise.resolve().then(() => fn(payload)).catch(()=>{ /* listener bugs must not break sync */ })));
}
export function onBackup(evt, fn){
  (B.listeners[evt] = B.listeners[evt] || []).push(fn);
  return () => { B.listeners[evt] = (B.listeners[evt] || []).filter(f => f !== fn); };
}
function setStatus(patch){ Object.assign(B.status, patch); emit('status', { ...B.status }); }

// MizikiSocial is a real global (src/miziki-social.js, a classic script
// loaded just before this one — see CLAUDE.md's own note on why), never
// imported — but a Node unit test has no such global at all, and nothing
// here should ever throw just because the social layer hasn't loaded
// (same "behaves exactly as before" guarantee every other MizikiSocial
// caller in the app already gets). getSocial() is the one place that
// checks, so every call site below just gets null instead of a
// ReferenceError.
function getSocial(){ return typeof MizikiSocial === 'undefined' ? null : MizikiSocial; }
function getClient(){ const soc = getSocial(); return soc ? soc.getClient() : null; }

/* ================= device identity ================= */
function makeDeviceId(){
  if(typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  // fallback for a browser without crypto.randomUUID — v4-shaped, not
  // cryptographically strong, which doesn't matter here: it's a row key,
  // never a secret
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}
function guessDeviceLabel(){
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  if(/iPhone/.test(ua)) return 'iPhone';
  if(/iPad/.test(ua)) return 'iPad';
  if(/Android/.test(ua)) return 'Android device';
  if(/Macintosh/.test(ua)) return 'Mac';
  if(/Windows/.test(ua)) return 'Windows PC';
  return 'This device';
}
async function ensureDeviceId(){
  if(S.deviceId) return S.deviceId;
  let id = await meta.get('deviceId');
  if(!id){ id = makeDeviceId(); await meta.put('deviceId', id); }
  S.deviceId = id;
  let label = await meta.get('deviceLabel');
  if(!label){ label = guessDeviceLabel(); await meta.put('deviceLabel', label); }
  S.deviceLabel = label;
  return id;
}

async function restorePending(){
  const p = await meta.get('pendingBackupEntries');
  if(p && typeof p === 'object'){
    B.pending.overlays = p.overlays || {};
    B.pending.playlistItems = p.playlistItems || [];
    B.pending.albumOrderItems = p.albumOrderItems || [];
    B.pending.covers = p.covers || {};
  }
}
function persistPending(){ meta.put('pendingBackupEntries', B.pending).catch(() => {}); }

async function loadUploadedHashes(){
  if(B.uploadedHashes) return B.uploadedHashes;
  const saved = await meta.get('uploadedImageHashes');
  B.uploadedHashes = new Set(Array.isArray(saved) ? saved : []);
  return B.uploadedHashes;
}
function persistUploadedHashes(){ meta.put('uploadedImageHashes', [...B.uploadedHashes]).catch(() => {}); }

// RF18 (docs/12_REFINE.md): S.backupPushSeq is loaded once, like deviceId,
// then bumped and persisted on every push *attempt* (not only a
// successful one) — see state.js's own comment for why this is a
// separate counter from S.backupSeq. Persisting before the network call
// (not after) means a push that crashes/throws mid-flight still leaves a
// higher number behind than whatever's already on the server, so a later
// retry of the same attempt never reuses a seq a different, since-
// succeeded push already claimed.
let backupPushSeqLoaded = false;
async function nextBackupPushSeq(){
  if(!backupPushSeqLoaded){
    backupPushSeqLoaded = true;
    const saved = await meta.get('backupPushSeq');
    if(typeof saved === 'number') S.backupPushSeq = saved;
  }
  S.backupPushSeq += 1;
  await meta.put('backupPushSeq', S.backupPushSeq);
  return S.backupPushSeq;
}

/* ================= SO2: ratings, sleeve notes and pins ================= */
// They live in MizikiSocial's own state (src/miziki-social.js), which works
// signed out and stays import-free, so the backup reads them through
// backupItems() and stamps them here when that module reports a local edit.
const SOCIAL_FIELD_STAMPS = { rating: 'albumRating', note: 'albumSleeveNote', anchor: 'albumNoteAnchor' };
function socialBackupItems(){
  const soc = getSocial();
  const b = soc && soc.backupItems ? soc.backupItems() : null;
  if(!b) return {};
  return { albumRating: b.ratings, albumSleeveNote: b.notes, albumNoteAnchor: b.anchors, pins: b.pins };
}
export function noteSocialEdit(evt){
  if(!evt) return;
  if(evt.field === 'pins') touchBackupField('pins');
  else if(SOCIAL_FIELD_STAMPS[evt.field] && evt.albumId != null) touchBackupKey(SOCIAL_FIELD_STAMPS[evt.field], evt.albumId);
  else return;
  meta.put('backupUpdatedAt', S.backupUpdatedAt).catch(() => {});
  meta.put('backupSeq', S.backupSeq).catch(() => {});
  scheduleBackupSync();
}

/* ================= building this device's own snapshot ================= */
function buildLocalState(){
  return {
    deviceId: S.deviceId,
    historyClearedAt: S.historyClearedAt,
    tracks: S.tracks,
    playlists: S.playlists,
    albumOrder: S.albumOrder,
    albumSort: S.albumSort,
    albumDisplay: S.albumDisplay,
    trackDisplay: S.trackDisplay,
    albumEdge: S.albumEdge,
    albumLookPref: S.albumLookPref,
    // AU9 (docs/16_AUDIO.md §5): the personal per-album format override —
    // backed up/synced the same per-key last-write-wins shape as
    // albumLookPref just above ("syncs in your backup" — friends seeing the
    // automatic format is AU11's own territory).
    albumFormat: S.albumFormat,
    // GF6 (docs/29_GATEFOLD.md): the back-cover image claim — same
    // per-key last-write-wins shape as albumFormat just above.
    albumBackCover: S.albumBackCover,
    // GF7 (docs/29_GATEFOLD.md): the liner-notes override — same per-key
    // last-write-wins shape as albumFormat/albumBackCover just above.
    albumLinerNote: S.albumLinerNote,
    // GS10 (docs/30_GROOVES_AND_SHELF.md): the "Keep for…" claim — same
    // per-key last-write-wins shape as albumFormat just above.
    albumKeptFor: S.albumKeptFor,
    // BM4 (docs/46_BOOKMARKS.md): marks in long tracks, keyed by track
    // identity -- same per-key last-write-wins shape as albumKeptFor.
    trackMarks: S.trackMarks,
    albumSplits: S.albumSplits,
    albumEditions: S.albumEditions,   // MZF-1 rule 7 (library/editions.js)
    // SO2 (docs/52_SOCIAL_OFF.md): rating, sleeve note, note anchor and
    // pins, read from MizikiSocial's own state (see socialBackupItems()).
    ...socialBackupItems(),
    // D2 (docs/DESKTOP_LAYOUT.md): theme is device-only by that doc's own
    // default -- stripped here, not in serializePrefs itself, since it's
    // still a perfectly normal local pref (saveMeta()'s own
    // serializePrefs(S) call, in storage/meta.js, keeps it) -- only the
    // uploaded copy must never carry it, or a pinned choice on one device
    // would silently follow the account to every other one via prefs'
    // existing last-write-wins sync.
    // CEREMONY §6: the slipmat flags are device-only too, since the image
    // they point at never leaves this device.
    // AU7 (docs/16_AUDIO.md §6): deviceVolume is device-only too — a
    // desktop volume choice has no reason to follow the account to a
    // phone, which never shows the control at all. mono/balance are
    // ordinary, synced prefs (not stripped here).
    prefs: (() => {
      const p = serializePrefs(S);
      delete p.theme; delete p.slipmatCustom; delete p.slipmatWordmark; delete p.slipmatDim;
      delete p.deviceVolume;
      // LA1 (docs/36A_LIBRARY_AND_LAUNCH.md): when the launch intro last
      // played is a fact about this device's own cold starts, not the
      // account -- same device-only carve-out as theme/deviceVolume above.
      delete p.lastLaunchAt;
      return p;
    })(),
    profileName: S.profile.name || '',
    trackPlayCounts: S.trackPlayCounts,
    sessionCounts: S.sessionCounts,
    metalEligibleSessions: S.metalEligibleSessions,
    trackMetalEligiblePlays: S.trackMetalEligiblePlays,
    // DA5 (docs/DAY_ARC.md): per-device counters, same shape/rule as
    // trackPlayCounts above
    phasePlayCounts: S.phasePlayCounts,
    albumPhaseCounts: S.albumPhaseCounts,
    // GS1 (docs/30_GROOVES_AND_SHELF.md): same per-device-counter rule as
    // phasePlayCounts/albumPhaseCounts above — the cross-device sum lands
    // in S.mergedStats (applyMerged() below), never folded back into these
    // fields themselves.
    phasePlayCountsByDay: S.phasePlayCountsByDay,
    albumPlayCountsByDay: S.albumPlayCountsByDay,
    seasonSummaries: S.seasonSummaries,
    trackLastPlayed: S.trackLastPlayed,
    albumLastPlayed: S.albumLastPlayed,
    // RW7 (docs/23_RHYTHM_AND_WEAR.md): min merge, the mirror of
    // albumLastPlayed's max merge just above.
    albumFirstPlayed: S.albumFirstPlayed,
    rareUnlocked: S.rareUnlocked,
    // PRESSINGS_110 PR7 (docs/PRESSINGS_110.md §8): "store earned zoetropes
    // and day-progress with the account backup" — same shape/rule as
    // rareUnlocked right above, its own independent milestone pool.
    zoetropeUnlocked: S.zoetropeUnlocked,
    zoetropeDayProgress: S.zoetropeDayProgress,
    // GS2 (docs/30_GROOVES_AND_SHELF.md): the played-through log, same
    // backed-up/union-by-id posture as zoetropeUnlocked just above —
    // written back wholesale by applyMerged() below, the same "already
    // idempotent, no mergedStats detour needed" reasoning rareUnlocked/
    // achievements/collection already have (unlike a numeric per-device
    // counter, re-uploading another device's own entries changes nothing
    // on the next merge).
    playedThrough: S.playedThrough,
    achievements: S.achievements,
    collection: S.collection,
    // ST4 (docs/32_SHELF_AND_TURNTABLES.md): turntablesFound/
    // turntableProgress are the same posture as achievements/
    // zoetropeDayProgress above; firstEverPlayedAt is the Slate
    // turntable's own single account-wide min-merged timestamp.
    turntablesFound: S.turntablesFound,
    turntableProgress: S.turntableProgress,
    // FR1 (docs/51_FREE.md)
    roomsFound: S.roomsFound,
    // WX2 (docs/53_WEATHER.md): the same day-set shape as turntableProgress.
    roomDays: S.roomDays,
    firstEverPlayedAt: S.firstEverPlayedAt,
    // PC2 (docs/76_PRESSINGS_388.md)
    pressingLuck: S.pressingLuck,
    sealedIds: [...S.sealed],
    brokenSealIds: [...S.sealedBroken],
    overlaysRaw: B.overlaysRawCache || [],
    // RF17 (docs/12_REFINE.md): add-wins playlist membership, local-id
    // keyed — converted to identityKey inside toDoc() itself, same as
    // playlists/albumOrder's own items arrays always have been.
    playlistMembershipAt: S.playlistMembershipAt,
    // step 07, B4 — null until a picture has been set and re-encoded at
    // least once (uploadedAt isn't a precondition; a hash can be claimed
    // here before its upload actually finishes, same as a cover's own
    // overlay.cover field — see applyEdit()'s call into queueCoverUpload)
    picture: S.profile.pictureHash ? { hash: S.profile.pictureHash, updatedAt: S.backupUpdatedAt.picture } : null,
    updatedAt: S.backupUpdatedAt,
  };
}

/* ================= push: upload this device's own doc ================= */
async function pushBackup(){
  const client = getClient();
  if(!client) return { ok:false };
  const { data } = await client.auth.getUser();
  const uid = data && data.user && data.user.id;
  if(!uid) return { ok:false };
  await ensureDeviceId();
  B.overlaysRawCache = await overlaysRepo.all();
  const doc = toDoc(buildLocalState());
  // RF19 (docs/12_REFINE.md, "verify, and keep a way back"), point 1: a
  // checksum of the doc's own canonical (key-order-independent) JSON form,
  // computed and sent alongside it — see fetchRemoteRows() below for the
  // matching verify-on-pull half.
  const checksum = await sha256Hex(new TextEncoder().encode(canonicalStringify(doc)));
  // RF18: goes through put_library_backup() (migration 013_backup_seq.sql)
  // instead of a plain upsert — its own ON CONFLICT only applies when
  // p_seq is strictly higher than whatever doc_seq is already stored, so
  // a stale, late-arriving retry (BACKOFF below, or two overlapping push
  // attempts) can never clobber a newer doc this device already landed.
  const seq = await nextBackupPushSeq();
  const { error } = await client.rpc('put_library_backup', {
    p_device: S.deviceId, p_seq: seq, p_doc: doc,
    p_device_label: S.deviceLabel, p_schema_version: SCHEMA_VERSION,
    p_checksum: checksum,
  });
  if(error) throw error;
  await flushPendingImages(client, uid);
  // DA5 (docs/DAY_ARC.md): "updated at most daily" piggybacks this same
  // debounced/offline-safe push cycle rather than a timer of its own —
  // see maybePushListeningRhythm()'s own comment below for the gate.
  await maybePushListeningRhythm();
  return { ok:true };
}

/* ================= listening rhythm (step DA5, docs/DAY_ARC.md) =================
   The shared half of listening rhythm: an opt-in (default off), at-most-
   daily snapshot of the aggregate {verdict, shares} only — never raw
   plays, never S.phasePlayCounts/S.albumPhaseCounts themselves, which
   stay local like every other per-device counter (see the backup
   key-inventory table, CLAUDE.md). Written through MizikiSocial's own
   setListeningRhythm() (updateProfile()'s own validated write path), not
   a direct `.from('profiles').update(...)` the way avatar_url above is —
   unlike that one write (which the sync engine itself derives from a
   Storage upload's own result), this one has real, reusable shape
   validation worth going through once rather than duplicating here. */
const RHYTHM_PUSH_INTERVAL_MS = 24 * 60 * 60 * 1000;
let rhythmPushedAtLoaded = false;
async function ensureRhythmPushedAt(){
  if(rhythmPushedAtLoaded) return;
  rhythmPushedAtLoaded = true;
  const saved = await meta.get('rhythmPushedAt');
  if(typeof saved === 'number') S.rhythmPushedAt = saved;
}
function setRhythmPushedAt(at){
  S.rhythmPushedAt = at;
  meta.put('rhythmPushedAt', at).catch(() => {});
}
// null (not a thrown error) when there's nothing to share yet — below the
// 20-play gate (DA5 point 2) is the ordinary "just signed up" case, not a
// failure, so every caller treats it the same way a signed-out/not-
// configured social layer already is: a quiet no-op, not a surfaced error.
// RF22 (docs/12_REFINE.md, "words that invite", point 3): "a season," not
// a lifetime -- windowed to RHYTHM_WINDOW_DAYS the same way the local
// card/share chip now are, so the 20-play gate is also a lately gate: a
// published rhythm that's gone stale (nothing played in a season) clears
// itself on the next push rather than keep advertising an old habit.
// The published payload's own shape ({verdict, shares}) is unchanged.
function buildRhythmPayload(){
  const { total, shares } = computeRhythmShares(windowedPhaseCounts(S.phasePlayCountsByDay, Date.now(), RHYTHM_WINDOW_DAYS));
  if(total < RHYTHM_MIN_PLAYS) return null;
  return { verdict: rhythmVerdictLabel(shares), shares };
}
// Called from pushBackup()'s own already-running cycle, every ordinary
// debounced sync — a no-op unless the Privacy switch is on, the daily
// interval has actually elapsed, and there's enough data to share at all.
async function maybePushListeningRhythm(){
  // best-effort, piggybacked onto a push that has already actually
  // succeeded by the time this runs (see pushBackup()'s own call site) --
  // any failure here (a missing/old MizikiSocial build without
  // getSettings()/setListeningRhythm(), a network hiccup on just this one
  // extra write) must never turn an otherwise-successful backup push into
  // a failed one, the same posture cleanupOrphanedImages() already has.
  try{
    const soc = getSocial();
    if(!soc || typeof soc.getSettings !== 'function' || typeof soc.setListeningRhythm !== 'function') return;
    if(!soc.getSettings().shareListeningRhythm) return;
    await ensureRhythmPushedAt();
    if(Date.now() - S.rhythmPushedAt < RHYTHM_PUSH_INTERVAL_MS) return;
    const payload = buildRhythmPayload();
    if(!payload) return;   // not 20 plays yet -- the next push after that picks it up
    const r = await soc.setListeningRhythm(payload);
    if(r && r.ok) setRhythmPushedAt(Date.now());
  }catch(_e){ /* best-effort -- see the comment above */ }
}
// The Privacy screen's own switch handler calls this directly (DA5 point
// 3's "updated... immediately when the switch is flipped") rather than
// waiting out the daily interval above, which exists only to keep an
// *already-on* switch's shared value from going stale, not to gate the
// very first share or an explicit turn-off. Turning off always clears the
// column right away, even if nothing was ever actually shared (a harmless
// no-op null-over-null write) -- simpler than first checking whether a
// value exists, and it's what makes "flip off" an unconditional guarantee
// rather than one with its own exception.
export async function pushOrClearListeningRhythm(on){
  const soc = getSocial();
  if(!soc) return { ok:false };
  await ensureRhythmPushedAt();
  if(!on){
    const r = await soc.setListeningRhythm(null);
    if(r && r.ok) setRhythmPushedAt(0);
    return r;
  }
  const payload = buildRhythmPayload();
  if(!payload) return { ok:true, skipped:true };
  const r = await soc.setListeningRhythm(payload);
  if(r && r.ok) setRhythmPushedAt(Date.now());
  return r;
}

/* ================= images: upload (step 07, B4) =================
   Called right after the local write (applyEdit()'s artBlob branch,
   persistProfile()'s avatar branch) — re-encodes and hashes immediately
   (fast, local, no network) so the doc's own cover/picture claim is
   correct the moment the next sync fires, then leaves the actual network
   upload to flushPendingImages(), which runs as part of the same
   debounced/backoff push cycle as the doc itself (point 5: "the same
   continuous, debounced, offline-safe queue as B3") rather than a queue
   of its own. Never awaited by anything on the playback path — both
   callers are already deep in an async edit/save flow, nowhere near
   play(). */
export async function queueCoverUpload(trackId, blob){
  try{
    const { hash } = await prepareCoverUpload(blob);
    const existing = await overlaysRepo.get(trackId);
    await overlaysRepo.put(Object.assign({}, existing, { id: trackId, cover: { hash, updatedAt: Date.now() } }));
    scheduleBackupSync();
  }catch(_e){ /* a failed re-encode just means no cover backup claim this round */ }
}
// GF6 (docs/29_GATEFOLD.md): the album-keyed twin of queueCoverUpload()
// above — stamps the claim immediately (local, fast), leaves the actual
// network upload to flushPendingImages() same as every other image here.
// The blob itself is already stored by the caller (gatefold/back-cover.js's
// setAlbumBackCoverImage(), in the artwork store under 'back:<albumKey>')
// before this is called — this only ever touches the claim.
export async function queueBackCoverUpload(albumId, blob){
  try{
    const { hash } = await prepareCoverUpload(blob);
    S.albumBackCover[albumId] = { hash, updatedAt: Date.now() };
    await meta.put('albumBackCover', S.albumBackCover);
    touchBackupKey('albumBackCover', albumId);
    scheduleBackupSync();
  }catch(_e){ /* a failed re-encode just means no back-cover claim this round */ }
}
// "Use Miziki default" (GF6 point 1's menu) — a tombstone, the same "wins
// by timestamp" shape as revertTrack()'s cover:null above, just per-album
// instead of per-track. The artwork row itself is deleted by the caller.
export async function clearBackCoverClaim(albumId){
  delete S.albumBackCover[albumId];
  await meta.put('albumBackCover', S.albumBackCover);
  touchBackupKey('albumBackCover', albumId);
  scheduleBackupSync();
}
export async function queueAvatarUpload(blob){
  try{
    const { hash } = await prepareAvatarUpload(blob);
    S.profile.pictureHash = hash;
    touchBackupField('picture');
    // storage/meta.js's own queueSave()/saveMeta() is exactly the module
    // this file must never import (see the header note above) — it
    // reaches player/background.js -> player/transport.js ->
    // library/view.js, the same chain-explosion risk as library/view.js
    // or record-art/looks.js directly. meta.put() alone, on the already-
    // imported `meta` from storage/repo.js (a leaf), writes the same
    // backupUpdatedAt row immediately, with no debounce and no new edge.
    meta.put('backupUpdatedAt', S.backupUpdatedAt).catch(() => {});
    const prof = await profileRepo.get('me');
    await profileRepo.put(Object.assign({}, prof, { k:'me', pictureHash: hash }));
    scheduleBackupSync();
  }catch(_e){ /* same as above */ }
}

async function uploadOne(client, uid, bucket, hash, blob){
  const set = await loadUploadedHashes();
  const tag = bucket + ':' + hash;
  if(set.has(tag)) return true;
  const path = uid + '/' + (bucket === 'avatars' ? 'avatar-' : '') + hash + '.jpg';
  const { error } = await client.storage.from(bucket).upload(path, blob, { contentType: 'image/jpeg', upsert: true });
  if(error) return false;
  set.add(tag);
  persistUploadedHashes();
  return true;
}

// One upload attempt per track with a custom-cover claim, plus one for
// the profile picture if set — small enough in practice (a handful of
// custom covers, at most one avatar) to just re-scan every push cycle
// rather than track a separate "needs upload" queue; uploadOne()'s own
// uploadedHashes check already makes a repeat scan with nothing new a
// no-op. Re-encodes from the original locally-stored blob each time
// (prepareCoverUpload/prepareAvatarUpload are deterministic) rather than
// keeping a second copy of the re-encoded bytes around.
async function flushPendingImages(client, uid){
  const overlaysNow = await overlaysRepo.all();
  for(const o of overlaysNow){
    if(!o.cover || !o.cover.hash) continue;
    const artRec = await artworkRepo.get(o.id);
    if(!artRec || !artRec.blob) continue;
    const { blob, hash } = await prepareCoverUpload(artRec.blob);
    if(hash !== o.cover.hash) continue;   // the stored art changed since the hash was stamped; next edit will restamp it
    await uploadOne(client, uid, 'covers', hash, blob);
  }
  // GF6: one upload attempt per album with a back-cover claim — same
  // "re-scan every push cycle" posture as the per-track loop just above,
  // reusing the exact same 'covers' bucket (content-addressed by hash, so
  // a back cover sharing bytes with an existing cover is just a shared
  // file, never a second upload).
  for(const albumId of Object.keys(S.albumBackCover || {})){
    const claim = S.albumBackCover[albumId];
    if(!claim || !claim.hash) continue;
    const artRec = await artworkRepo.get('back:' + albumId);
    if(!artRec || !artRec.blob) continue;
    const { blob, hash } = await prepareCoverUpload(artRec.blob);
    if(hash !== claim.hash) continue;
    await uploadOne(client, uid, 'covers', hash, blob);
  }
  const prof = await profileRepo.get('me');
  if(prof && prof.pictureHash && prof.pictureBlob){
    const { blob, hash } = await prepareAvatarUpload(prof.pictureBlob);
    if(hash === prof.pictureHash && await uploadOne(client, uid, 'avatars', hash, blob)){
      const { data } = client.storage.from('avatars').getPublicUrl(uid + '/avatar-' + hash + '.jpg');
      // SO1 (docs/52_SOCIAL_OFF.md): the picture itself is backed up either
      // way (restore reads it by hash), but its address only goes on the
      // public profile while the social side is on.
      if(data && data.publicUrl && socialFeaturesOn()) await client.from('profiles').update({ avatar_url: data.publicUrl }).eq('id', uid);
    }
  }
  await cleanupOrphanedImages(client, uid, overlaysNow, prof);
}

// pure: given a bucket's current file list ({name, hash, updatedAt}) and
// the set of hashes still referenced anywhere, returns the filenames that
// reference none of them and are therefore safe to delete — point 5's
// "no other entry in the user's merged doc still references that hash".
// keepNewest (point 5's avatar rule: "keep at most one unreferenced
// avatar file per user") skips that many of the most-recently-updated
// unreferenced files rather than deleting every one of them outright, so
// a device mid-sync still has something to fall back to; covers pass 0,
// since an orphaned cover can always be re-derived from the file's own
// embedded art instead.
export function orphanedFiles(files, referencedHashes, keepNewest){
  const unreferenced = (files || []).filter(f => !referencedHashes.has(f.hash));
  if(!keepNewest) return unreferenced.map(f => f.name);
  return unreferenced.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(keepNewest).map(f => f.name);
}

function parseHashFromFilename(name, prefix){
  const m = name.match(prefix ? /^avatar-([0-9a-f]+)\.jpg$/ : /^([0-9a-f]+)\.jpg$/);
  return m ? m[1] : null;
}
async function listBucketFiles(client, bucket, uid){
  const { data } = await client.storage.from(bucket).list(uid);
  return (data || []).map(f => ({
    name: f.name, hash: parseHashFromFilename(f.name, bucket === 'avatars'),
    updatedAt: f.updated_at ? new Date(f.updated_at).getTime() : 0,
  })).filter(f => f.hash);
}
async function cleanupOrphanedImages(client, uid, overlaysNow, prof){
  try{
    const coverHashes = new Set(overlaysNow.filter(o => o.cover && o.cover.hash).map(o => o.cover.hash));
    // GF6: a back cover's hash lives in the same 'covers' bucket, so it
    // has to count as referenced here too, or an orphan sweep would
    // delete a back-cover image thinking no claim anywhere still wants it.
    Object.values(S.albumBackCover || {}).forEach(c => { if(c && c.hash) coverHashes.add(c.hash); });
    const coverFiles = await listBucketFiles(client, 'covers', uid);
    const staleCovers = orphanedFiles(coverFiles, coverHashes, 0);
    if(staleCovers.length) await client.storage.from('covers').remove(staleCovers.map(n => uid + '/' + n));

    const avatarHashes = new Set(prof && prof.pictureHash ? [prof.pictureHash] : []);
    const avatarFiles = await listBucketFiles(client, 'avatars', uid);
    const staleAvatars = orphanedFiles(avatarFiles, avatarHashes, 1);
    if(staleAvatars.length) await client.storage.from('avatars').remove(staleAvatars.map(n => uid + '/' + n));
  }catch(_e){ /* best-effort housekeeping — never worth failing the sync cycle over */ }
}

/* ================= images: download on restore (step 07, B4) =================
   Only fetched when a matching local track (or the local profile) exists
   — a cover/avatar for a track this device doesn't have yet stays
   pending, the same "kept, not dropped" shape B3 already uses for
   playlist/albumOrder/overlay entries, resolved later by
   reconcileImportedTrack(). A hash this device already has locally
   (artwork/profile store already holds it) is never re-fetched. */
async function queueCoverDownload(client, uid, t, entry){
  const existing = await overlaysRepo.get(t.id);
  const localAt = (existing && existing.cover && existing.cover.updatedAt)
    || (existing && existing.reverted ? existing.revertedAt : 0) || 0;
  if((entry.at || 0) <= localAt) return;
  if(!entry.hash){
    await artworkRepo.del(t.id);
    await overlaysRepo.put(Object.assign({}, existing, { id: t.id, cover: null }));
  } else {
    const { data, error } = await client.storage.from('covers').download(uid + '/' + entry.hash + '.jpg');
    if(error || !data) return;   // not uploaded yet, or offline — retried on the next pull
    await artworkRepo.put({ id: t.id, blob: data });
    await overlaysRepo.put(Object.assign({}, existing, { id: t.id, cover: { hash: entry.hash, updatedAt: entry.at } }));
  }
  const albumId = albumKey(t);
  await deleteCrateArtTiers(albumId);
  buildCrateTier(albumId, 'S').catch(() => {});
  emit('applied');
}
async function queueAvatarDownload(client, uid, picture){
  if(!picture) return;
  const prof = await profileRepo.get('me');
  const localAt = (prof && prof.pictureUpdatedAt) || 0;
  if(!picture.hash || (picture.at || 0) <= localAt) return;
  const { data, error } = await client.storage.from('avatars').download(uid + '/avatar-' + picture.hash + '.jpg');
  if(error || !data) return;
  if(S.profile.art) try{ URL.revokeObjectURL(S.profile.art); }catch(_e){} // already revoked/not a blob: URL -- expected, not logged
  S.profile.artBlob = data;
  S.profile.art = URL.createObjectURL(data);
  S.profile.pictureHash = picture.hash;
  await profileRepo.put(Object.assign({}, prof, {
    k:'me', pictureBlob: data, pictureHash: picture.hash, pictureUpdatedAt: picture.at,
  }));
  emit('applied');
}

/* ================= pull: fetch every row, merge, apply ================= */
// RF18 (docs/12_REFINE.md), point 3: a per-device updated_at cursor, kept
// in meta, so a pull that finds nothing changed on a given device doesn't
// re-download that device's whole doc — only its own cheap cursor row.
// B.rowCache is {deviceId: {updatedAt, row}}; loaded once per session the
// same lazy-on-first-use shape as B.uploadedHashes above.
let rowCacheLoaded = false;
async function ensureRowCache(){
  if(rowCacheLoaded) return;
  rowCacheLoaded = true;
  const saved = await meta.get('remoteRowCache');
  B.rowCache = (saved && typeof saved === 'object') ? saved : {};
}
function persistRowCache(){ meta.put('remoteRowCache', B.rowCache).catch(() => {}); }

// RF19, point 1: a checksum mismatch found during the most recent
// fetchRemoteRows() call — read by runPull() right after
// pullAndMergeBackup() resolves, so its own unconditional success-path
// setStatus({lastError:null}) doesn't silently clobber a checksum failure
// that happened during a pull that otherwise completed without throwing
// (a dropped row is reported, never an exception — the rest of the merge
// still has to proceed with every other, verified row).
let lastChecksumFailure = null;

async function fetchRemoteRows(client){
  await ensureRowCache();
  lastChecksumFailure = null;
  // cheap first pass: every device's own cursor, no doc bytes at all
  const { data: cursorRows, error: cursorError } = await client.from(SCHEMA_TABLE).select('device_id, updated_at');
  if(cursorError) throw cursorError;
  const seenIds = new Set();
  const changedIds = [];
  (cursorRows || []).forEach(r => {
    seenIds.add(r.device_id);
    const cached = B.rowCache[r.device_id];
    if(!cached || cached.updatedAt !== r.updated_at) changedIds.push(r.device_id);
  });
  // a device whose row was deleted (account cascade, or a device this
  // account never had) has nothing left to merge from — drop its cache
  // entry rather than keep handing a stale doc to every future merge
  Object.keys(B.rowCache).forEach(id => { if(!seenIds.has(id)) delete B.rowCache[id]; });
  if(changedIds.length){
    const { data: fullRows, error: fullError } = await client.from(SCHEMA_TABLE)
      .select('device_id, doc, updated_at, checksum').in('device_id', changedIds);
    if(fullError) throw fullError;
    // RF19, point 1: verify each freshly-fetched row's own checksum before
    // it's ever allowed to sit in the cache (and thus ever reach a merge).
    // A row with no checksum at all is a pre-RF19 row — accepted without
    // verification, for backward compatibility, same as every other
    // forward/backward-compat rule in this file. A row whose checksum
    // doesn't match its own doc is corrupted in transit or at rest —
    // dropped (never cached, so it can never be merged) and reported via
    // the same lastError the Account screen already surfaces.
    for(const r of (fullRows || [])){
      if(r.checksum){
        const expected = await sha256Hex(new TextEncoder().encode(canonicalStringify(r.doc)));
        if(expected !== r.checksum){
          lastChecksumFailure = { message: 'A backup row failed verification and was skipped.', deviceId: r.device_id };
          continue;
        }
      }
      B.rowCache[r.device_id] = { updatedAt: r.updated_at, row: r.doc };
    }
    persistRowCache();
  }
  return [...seenIds].map(id => B.rowCache[id] ? Object.assign({}, B.rowCache[id].row, { deviceId: id }) : null).filter(Boolean);
}

// Everything a pull adopts into S, as it is stored: {meta key: value} and
// {albumId: record} for the two stores of their own. Saved here because
// nothing else saves them unless this device happens to change them itself:
// restored metals, finds and names were gone after closing the app.
// (mergedStats, roomsFound, roomDays and the per-album claims save
// themselves in applyMerged().)
const withoutArt = map => {
  const out = {};
  Object.keys(map).forEach(k => { out[k] = Object.assign({}, map[k]); delete out[k].art; });   // a runtime-only object URL
  return out;
};
function adoptedMeta(){
  return {
    playlists: S.playlists.map(p => ({name: p.name, items: p.items.slice(), system: p.system})),
    albumOrder: S.albumOrder,
    albumSort: S.albumSort,
    albumDisplay: withoutArt(S.albumDisplay),
    trackDisplay: withoutArt(S.trackDisplay),
    albumEdge: S.albumEdge,
    albumLookPref: S.albumLookPref,
    albumFormat: S.albumFormat,
    rareUnlocked: S.rareUnlocked,
    zoetropeUnlocked: S.zoetropeUnlocked,
    zoetropeDayProgress: S.zoetropeDayProgress,
    playedThrough: S.playedThrough,
    turntablesFound: S.turntablesFound,
    turntableProgress: S.turntableProgress,
    trackLastPlayed: S.trackLastPlayed,
    albumLastPlayed: S.albumLastPlayed,
    albumFirstPlayed: S.albumFirstPlayed,
    firstEverPlayedAt: S.firstEverPlayedAt,
    pressingLuck: S.pressingLuck,
    sealedAlbums: {init: true, ids: [...S.sealed]},
    sealedBrokenAlbums: {ids: [...S.sealedBroken]},
  };
}
function adoptedState(){
  const text = map => {
    const out = {};
    Object.keys(map).forEach(k => { out[k] = JSON.stringify(map[k]); });
    return out;
  };
  return { meta: text(adoptedMeta()), achievements: text(withoutArt(S.achievements)), collection: text(withoutArt(S.collection)) };
}
// Writes only what the merge changed: most pulls change nothing.
async function persistAdopted(before){
  const after = adoptedState();
  const values = adoptedMeta(), metals = withoutArt(S.achievements), finds = withoutArt(S.collection);
  const changed = part => Object.keys(after[part]).filter(k => after[part][k] !== before[part][k]);
  await Promise.all([
    ...changed('meta').map(k => meta.put(k, values[k])),
    ...changed('achievements').map(id => achievementsRepo.put(metals[id])),
    ...changed('collection').map(id => collectionRepo.put(finds[id])),
  ]);
}

// Apply only the fields the B2 design says are safe to adopt directly —
// never the four per-device counters, which stay this device's own
// numbers forever (see backup-doc.js's own header comment: writing a
// cross-device total back into a per-device counter would double-count
// on the very next upload).
async function applyMerged(merged, ownLocal, client, uid, firstTime){
  if(merged.ownReset){
    // RF1 (docs/12_REFINE.md): history/clear.js's resetLocalHistory() is
    // the one place that zeroes *and persists* every field a full clear
    // touches (not just the four counters this branch used to reset in
    // memory, with nothing written to meta) — but it reaches library/
    // view.js's whole import web (see this file's own header comment), so
    // it can't be imported here directly. 'reset' is emitted the same way
    // 'applied' already is, for main.js to wire up; emitAwait (unlike
    // plain emit()) waits for that work to actually finish, since adopting
    // merged.historyClearedAt before it does would leave the old, not-yet-
    // reset counters queued up for the very next push.
    await emitAwait('reset');
    S.historyClearedAt = merged.historyClearedAt;
    await meta.put('historyClearedAt', S.historyClearedAt);
  }
  // after a reset, so what the reset just emptied counts as changed
  const before = adoptedState();
  Object.assign(S.rareUnlocked, merged.totals.rareUnlocked);
  // PRESSINGS_110 PR7: merged.totals.zoetropeUnlocked/zoetropeDayProgress
  // adopt the same way rareUnlocked does right above — a plain Object.assign
  // for the flag map, and a wholesale overwrite for the day-progress map
  // since unionDaySets() already returns the full, deduplicated per-album
  // union across every device (not something to merge piecemeal in place).
  Object.assign(S.zoetropeUnlocked, merged.totals.zoetropeUnlocked);
  Object.assign(S.zoetropeDayProgress, merged.totals.zoetropeDayProgress);
  // a cover is a runtime-only URL that never reaches a doc, so each record
  // keeps the one this device already has, as albumDisplay does below
  Object.assign(S.achievements, reattachArt(merged.totals.achievements, S.achievements));
  Object.assign(S.collection, reattachArt(merged.totals.collection, S.collection));
  // GS2 (docs/30_GROOVES_AND_SHELF.md)
  Object.assign(S.playedThrough, merged.totals.playedThrough);
  // ST4 (docs/32_SHELF_AND_TURNTABLES.md): turntablesFound/turntableProgress
  // adopt the same way achievements/zoetropeDayProgress do just above.
  Object.assign(S.turntablesFound, merged.totals.turntablesFound);
  Object.assign(S.turntableProgress, merged.totals.turntableProgress);
  // FR1 (docs/51_FREE.md)
  Object.assign(S.roomsFound, merged.totals.roomsFound || {});
  meta.put('roomsFound', S.roomsFound).catch(() => {});
  // WX2 (docs/53_WEATHER.md)
  Object.assign(S.roomDays, merged.totals.roomDays || {});
  meta.put('roomDays', S.roomDays).catch(() => {});
  Object.keys(merged.totals.maxFields.trackLastPlayed).forEach(k => {
    S.trackLastPlayed[k] = Math.max(S.trackLastPlayed[k] || 0, merged.totals.maxFields.trackLastPlayed[k]);
  });
  Object.keys(merged.totals.maxFields.albumLastPlayed).forEach(k => {
    S.albumLastPlayed[k] = Math.max(S.albumLastPlayed[k] || 0, merged.totals.maxFields.albumLastPlayed[k]);
  });
  // RW7: min merge, the mirror of albumLastPlayed just above -- an
  // existing local value with no incoming value for that key stays as-is,
  // same as the max fields do.
  Object.keys(merged.totals.minFields.albumFirstPlayed).forEach(k => {
    const incoming = merged.totals.minFields.albumFirstPlayed[k];
    S.albumFirstPlayed[k] = (S.albumFirstPlayed[k] != null) ? Math.min(S.albumFirstPlayed[k], incoming) : incoming;
  });
  // ST4: firstEverPlayedAt is albumFirstPlayed's scalar twin -- same
  // min-wins rule, no per-key map to walk.
  if(merged.totals.firstEverPlayedAt != null){
    S.firstEverPlayedAt = (S.firstEverPlayedAt != null) ? Math.min(S.firstEverPlayedAt, merged.totals.firstEverPlayedAt) : merged.totals.firstEverPlayedAt;
  }
  // PC2: this device's own number is one of the merged rows, so the result
  // is the one every device settles on. The 'applied' listener redraws.
  if(merged.pressingLuck) S.pressingLuck = merged.pressingLuck;
  // RF4 (docs/12_REFINE.md): the cross-device counter sums, kept as their
  // own value rather than folded into the per-device counters above (see
  // state.js's own S.mergedStats comment for why, and the readers that use
  // it) — persisted too, so the number a signed-in device shows survives a
  // reload without needing a fresh pull first.
  S.mergedStats = merged.totals.counters;
  await meta.put('mergedStats', S.mergedStats);
  // sealed/broken: union, broken wins (library/sealed.js's own data, kept
  // independent of listening history on purpose — SEALED spec §2)
  merged.sealed.sealed.forEach(id => { if(!merged.sealed.broken.includes(id)) S.sealed.add(id); });
  merged.sealed.broken.forEach(id => { S.sealed.delete(id); S.sealedBroken.add(id); });

  const byIdentity = {};
  ownLocal.tracks.forEach(t => { byIdentity[trackIdentityKey(t)] = t; });

  // RF17 (docs/12_REFINE.md): merged.itemWrites.<field> is already the
  // fully-reconstructed {key: value} map (mergeKeyedLastWriteWins already
  // merged every row's per-key stamps) — assigning it wholesale is correct,
  // not merged-in-place, since it already contains every key any row
  // (this device's own current doc included) had a value or a stamp for,
  // tombstoned keys genuinely absent.
  S.albumSort = merged.itemWrites.albumSort;
  // art is a runtime-only object URL, stripped before it ever reaches a
  // doc (backup-doc.js's stripArtMap) — reattach each entry's own local
  // art rather than blanking it out when another device's name/artist wins
  S.albumDisplay = reattachArt(merged.itemWrites.albumDisplay, S.albumDisplay);
  S.trackDisplay = reattachArt(merged.itemWrites.trackDisplay, S.trackDisplay);
  S.albumEdge = merged.itemWrites.albumEdge;
  S.albumLookPref = merged.itemWrites.albumLookPref;
  // AU9 (docs/16_AUDIO.md §5)
  S.albumFormat = merged.itemWrites.albumFormat;
  // GF6 (docs/29_GATEFOLD.md): the back-cover claim merges the same
  // wholesale-assign way as albumFormat above, but unlike a plain data
  // field also needs the actual image bytes fetched for whatever changed
  // -- captured here (prevBackCovers) before the overwrite so
  // applyBackCovers() below can tell a real change from a no-op.
  const prevBackCovers = S.albumBackCover;
  S.albumBackCover = merged.itemWrites.albumBackCover;
  meta.put('albumBackCover', S.albumBackCover).catch(() => {});
  applyBackCovers(merged.itemWrites.albumBackCover, prevBackCovers, client, uid).catch(() => {});
  // GF7 (docs/29_GATEFOLD.md): plain text, no bytes to fetch — a wholesale
  // assign is the whole job, same as albumFormat above.
  S.albumLinerNote = merged.itemWrites.albumLinerNote;
  meta.put('albumLinerNote', S.albumLinerNote).catch(() => {});
  // GS10 (docs/30_GROOVES_AND_SHELF.md): plain phase-word values, no bytes
  // to fetch — a wholesale assign is the whole job, same as albumLinerNote.
  S.albumKeptFor = merged.itemWrites.albumKeptFor;
  meta.put('albumKeptFor', S.albumKeptFor).catch(() => {});
  // BM4 (docs/46_BOOKMARKS.md): a wholesale assign, same as albumKeptFor;
  // main.js's 'applied' listener redraws the current track's marks, which
  // rebuild only if that track's marks actually changed.
  // The 'applied' listener (main.js) then places any artist these answers
  // don't know, and redraws.
  S.albumSplits = cleanAlbumSplits(merged.itemWrites.albumSplits);
  meta.put('albumSplits', S.albumSplits).catch(() => {});
  S.albumEditions = cleanAlbumEditions(merged.itemWrites.albumEditions);
  meta.put('albumEditions', S.albumEditions).catch(() => {});
  S.trackMarks = cleanTrackMarks(merged.itemWrites.trackMarks);
  meta.put('trackMarks', S.trackMarks).catch(() => {});
  // SO2 (docs/52_SOCIAL_OFF.md): already complete across every device, so
  // MizikiSocial takes each map wholesale, the same as albumKeptFor above.
  // pins is undefined until some device has sent a list, and then left alone.
  const soc = getSocial();
  if(soc && soc.adoptFromBackup){
    soc.adoptFromBackup({
      ratings: merged.itemWrites.albumRating || {},
      notes: merged.itemWrites.albumSleeveNote || {},
      anchors: merged.itemWrites.albumNoteAnchor || {},
      pins: merged.lastWrite.pins,
    });
  }
  applyPrefsPatch(merged.itemWrites.prefs);
  // The first time this device signs in to the account, every setting comes
  // along (main.js hands them to storage/meta.js's adoptPrefs()). After that
  // applyPrefsPatch()'s own comment holds: they stay this device's own.
  if(firstTime && merged.otherDevices) await emitAwait('settings', merged.itemWrites.prefs);
  const name = merged.lastWrite.profileName;
  if(typeof name === 'string' && name !== S.profile.name){
    S.profile.name = name;
    // Before the picture below, which reads this same row and writes it
    // back. A blank is never saved over a name: a device that never set one
    // sends a blank too.
    if(name) await profileRepo.put(Object.assign({}, await profileRepo.get('me'), { k:'me', name }));
  }
  // step 07, B4 — the picture itself is fetched lazily by
  // queueAvatarDownload, not applied as a plain value like the fields
  // above (there's nothing to assign synchronously but the hash/at pair,
  // and queueAvatarDownload already re-checks that against what's local)
  if(merged.lastWrite.picture !== undefined) queueAvatarDownload(client, uid, merged.lastWrite.picture).catch(() => {});

  applyPlaylists(composePlaylists(merged), byIdentity);
  applyAlbumOrder(merged.itemWrites.albumOrder, byIdentity);
  applyOverlays(merged.overlays, byIdentity);
  applyCovers(merged.covers, byIdentity, client, uid);

  persistPending();
  await persistAdopted(before);
  // no direct renderTracks()/applyDiscVariant() import here on purpose:
  // library/view.js is the single most circularly-connected module in the
  // app (six sibling modules plus crate/view.js), and record-art/looks.js
  // reaches the exact same hub through its own circular pair with
  // history/sessions.js (sessions.js -> library/thumbs.js ->
  // library/edit.js -> library/view.js) — importing either from here
  // would mean every real dependent of *this* file could reach that whole
  // graph too. main.js already imports renderTracks for the boot
  // sequence, so it listens for this event and calls it (and, since the
  // current track's disc can't refresh itself from here, re-plays the
  // disc variant the same way any other track-list redraw already does)
  // instead — see initBackupSync() below and main.js's own wiring.
  emit('applied');
}

// BM4: another device's doc is only ever trusted as far as its shape -- a
// value that isn't {at: [whole seconds] | null, updatedAt} is dropped
// rather than handed to player/marks.js. Seconds come back sorted, so the
// numbering (decision 7) matches on every device.
function cleanTrackMarks(map){
  const out = {};
  Object.keys(map || {}).forEach(k => {
    const v = map[k];
    if(!v || typeof v !== 'object') return;
    const at = Array.isArray(v.at)
      ? v.at.filter(s => Number.isInteger(s) && s >= 0).sort((a, b) => a - b)
      : null;
    out[k] = { at: at && at.length ? at : null, updatedAt: Number.isFinite(v.updatedAt) ? v.updatedAt : 0 };
  });
  return out;
}

// RF17: recombines the three merged playlist pieces (itemWrites.
// playlistDefs/playlistOrder, each already a full {name: value} map, and
// playlistMembership, {name: [identityKey...]}) into the same
// [{name, system, items}] shape applyPlaylists() has always taken —
// order's own LWW array, filtered against the merged (add-wins)
// membership, with any member identityKey missing from that array
// (added on a device whose own order array hasn't caught up yet)
// appended at the end rather than dropped.
function composePlaylists(merged){
  const defs = merged.itemWrites.playlistDefs || {};
  const order = merged.itemWrites.playlistOrder || {};
  const membership = merged.playlistMembership || {};
  const names = new Set([...Object.keys(defs), ...Object.keys(order), ...Object.keys(membership)]);
  const out = [];
  names.forEach(name => {
    const memberSet = new Set(membership[name] || []);
    if(!memberSet.size && !defs[name]) return;   // a name with no members and no def left is nothing at all
    const seen = new Set();
    const items = [];
    (order[name] || []).forEach(key => {
      if(memberSet.has(key) && !seen.has(key)){ items.push(key); seen.add(key); }
    });
    memberSet.forEach(key => { if(!seen.has(key)){ items.push(key); seen.add(key); } });
    out.push({ name, system: (defs[name] && defs[name].system) || null, items });
  });
  return out;
}
function reattachArt(incoming, existingLocal){
  const out = {};
  Object.keys(incoming || {}).forEach(k => {
    const prevArt = existingLocal && existingLocal[k] && existingLocal[k].art;
    out[k] = prevArt ? Object.assign({}, incoming[k], { art: prevArt }) : incoming[k];
  });
  return out;
}
function applyPrefsPatch(rawPrefs){
  // RF17 (docs/12_REFINE.md, point 4): remembered here, not just applied —
  // a key this build doesn't recognize (a newer device's own setting)
  // would otherwise quietly disappear the moment this device's own next
  // serializePrefs(S) is saved locally, since S never held it in memory at
  // all. rememberUnknownPrefsKeys() keeps it in storage/prefs.js's own
  // cache so serializePrefs() keeps echoing it back verbatim, both into
  // this device's local meta/'prefs' store and into its own next uploaded
  // doc, until a build that does understand it changes it for real.
  rememberUnknownPrefsKeys(rawPrefs);
  const parsed = parsePrefs(rawPrefs || {});
  // only the plain data fields that have no dedicated UI side effect of
  // their own are adopted here — applying every one of applyPrefs()'s UI
  // calls (setMode, bgUpdateUI, ...) on a background sync, mid-session,
  // would yank the screen out from under whatever the user is doing right
  // now. The ones with real UI/audio consequences stay this device's own
  // until the user actually changes them here, same as the B2 table's
  // "last write wins, per field" rule for prefs as a whole doc.
  if(shareStyleFrom(parsed.shareStyle)) S.shareStyle = shareStyleFrom(parsed.shareStyle);
  if(parsed.shareFormatByCard) Object.assign(S.shareFormatByCard, parsed.shareFormatByCard);
  if(parsed.librarySort) S.librarySort = parsed.librarySort;
  if(parsed.crateAnchor) S.crateAnchor = parsed.crateAnchor;
}

// Songs forgotten on this device keep their place in a list until the same
// file comes back (F3), but a backup can't carry them: it names a song by its
// tags, which left with the song. So their ids are put back after a merge,
// each after the item it followed.
function keepForgotten(oldItems, newItems){
  const out = newItems.slice();
  (oldItems || []).forEach((id, i) => {
    if(idxOf(id) >= 0 || out.includes(id) || looksLikeIdentityKey(id)) return;
    const at = i ? out.indexOf(oldItems[i - 1]) : -1;
    out.splice(i && at < 0 ? out.length : at + 1, 0, id);
  });
  return out;
}
function applyPlaylists(value, byIdentity){
  if(value === undefined) return;
  const old = new Map(S.playlists.map(p => [p.name, p.items]));
  const resolved = value.map(p => ({
    name: p.name, system: p.system,
    items: (p.items || []).map(key => {
      const t = byIdentity[key] || resolveIdentityKey(key, S.tracks);
      return t ? t.id : key;
    }),
  }));
  // anything still unresolved (an identity key, not a real local id — no
  // track with that identity exists on this device yet) is queued instead
  // of left sitting inside S.playlists, which the rest of the app assumes
  // only ever holds real file ids. It reconnects via reconcileImportedTrack
  // the moment a matching file is imported (step 06's "music re-added
  // later" requirement), the same "kept, not dropped" shape F3 already
  // established for a forgotten-but-not-deleted track's playlist entry.
  B.pending.playlistItems = [];
  resolved.forEach(p => {
    p.items = p.items.filter(idOrKey => {
      if(idxOf(idOrKey) >= 0 || !looksLikeIdentityKey(idOrKey)) return true;
      B.pending.playlistItems.push({ playlistName: p.name, identityKey: idOrKey });
      return false;
    });
    p.items = keepForgotten(old.get(p.name), p.items);
  });
  S.playlists = resolved;
}
function applyAlbumOrder(value, byIdentity){
  if(value === undefined) return;
  const out = {};
  B.pending.albumOrderItems = [];
  Object.keys(value).forEach(album => {
    out[album] = value[album].map(key => {
      const t = byIdentity[key] || resolveIdentityKey(key, S.tracks);
      return t ? t.id : key;
    }).filter(idOrKey => {
      if(idxOf(idOrKey) >= 0 || !looksLikeIdentityKey(idOrKey)) return true;
      B.pending.albumOrderItems.push({ album, identityKey: idOrKey });
      return false;
    });
    out[album] = keepForgotten(S.albumOrder[album], out[album]);
  });
  S.albumOrder = out;
}
// a real local id is "name|size|lastModified", so its last two parts are
// both digits. An identity key's last part is the title, which can be only
// digits too ("1999"), but then its album, the part before, almost never is.
// Checking idxOf() first (above) already resolves the common case; this is
// only for an id that isn't present.
function looksLikeIdentityKey(s){
  const parts = String(s).split('|');
  return !(parts.length === 3 && /^\d+$/.test(parts[1]) && /^\d+$/.test(parts[2]));
}

function applyOverlays(mergedOverlays, byIdentity){
  const pending = {};
  Object.keys(mergedOverlays).forEach(key => {
    const entry = mergedOverlays[key];
    const t = byIdentity[key] || resolveIdentityKey(key, S.tracks);
    if(!t){ pending[key] = entry; return; }
    applyOverlayToTrack(t, entry);
  });
  B.pending.overlays = pending;
}
function applyOverlayToTrack(t, entry){
  const i = idxOf(t.id);
  if(i < 0) return;
  if(entry.tombstone){
    overlaysRepo.put({ id: t.id, fields: null, reverted: true, revertedAt: entry.at }).catch(() => {});
    return;
  }
  overlaysRepo.get(t.id).then(existing => {
    // a local edit newer than the incoming one already wins locally
    // (loadOverlayFor() already applied it at boot) — only adopt the
    // remote fields when this device has nothing newer of its own
    if(existing && (existing.editedAt || 0) >= (entry.at || 0)) return;
    const merged = Object.assign({}, existing && existing.fields, entry.fields);
    overlaysRepo.put({ id: t.id, fields: merged, editedAt: entry.at }).then(() => {
      Object.assign(S.tracks[i].tags, entry.fields);
      emit('applied');
    });
  }).catch(() => {});
}

function applyCovers(coversMap, byIdentity, client, uid){
  if(!client) return;   // nothing to fetch from without a signed-in client
  const pending = {};
  Object.keys(coversMap || {}).forEach(key => {
    const entry = coversMap[key];
    const t = byIdentity[key] || resolveIdentityKey(key, S.tracks);
    if(!t){ pending[key] = entry; return; }
    queueCoverDownload(client, uid, t, entry).catch(() => {});
  });
  B.pending.covers = pending;
}

// GF6: the album-keyed twin of applyCovers()/queueCoverDownload() above --
// no identity-key resolution needed (an album id is already portable, no
// "doesn't exist on this device yet" case the way a track-keyed claim has),
// so this fetches directly rather than queuing into B.pending. Only albums
// whose hash actually changed from what prevMap already had are fetched --
// prevMap is this device's S.albumBackCover *before* applyMerged() overwrote
// it with the merged map, captured by the caller for exactly this comparison.
async function applyBackCovers(coversMap, prevMap, client, uid){
  if(!client) return;   // nothing to fetch from without a signed-in client
  for(const albumId of Object.keys(coversMap || {})){
    const entry = coversMap[albumId];
    const prevHash = prevMap && prevMap[albumId] && prevMap[albumId].hash;
    if(entry.hash === prevHash) continue;   // already have it locally
    const { data, error } = await client.storage.from('covers').download(uid + '/' + entry.hash + '.jpg');
    if(error || !data) continue;   // not uploaded yet, or offline -- retried on the next pull
    await artworkRepo.put({ id: 'back:' + albumId, blob: data });
  }
  // a tombstoned key (present in prevMap, absent from the merged map --
  // mergeKeyedLastWriteWins() drops a null-value winner entirely) means
  // "Use Miziki default" won the merge, so the locally-stored photo (if
  // any) has to go.
  for(const albumId of Object.keys(prevMap || {})){
    if(!(albumId in (coversMap || {}))) await artworkRepo.del('back:' + albumId);
  }
}

/* ================= reconciliation: a file is imported later ================= */
export function reconcileImportedTrack(t){
  const key = trackIdentityKey(t);
  const ov = B.pending.overlays[key];
  if(ov){
    delete B.pending.overlays[key];
    if(ov.tombstone){ /* nothing to apply — the embedded tags are already what shows */ }
    else { Object.assign(t.tags, ov.fields); overlaysRepo.put({ id: t.id, fields: ov.fields, editedAt: ov.at }).catch(() => {}); }
  }
  const cov = B.pending.covers[key];
  if(cov){
    delete B.pending.covers[key];
    const client = getClient();
    if(client){
      client.auth.getUser().then(({ data }) => {
        const uid = data && data.user && data.user.id;
        if(uid) queueCoverDownload(client, uid, t, cov).catch(() => {});
      }).catch(() => {});
    }
  }
  B.pending.playlistItems = B.pending.playlistItems.filter(entry => {
    if(entry.identityKey !== key) return true;
    const pl = S.playlists.find(p => p.name === entry.playlistName);
    if(pl && !pl.items.includes(t.id)) pl.items.push(t.id);
    return false;
  });
  B.pending.albumOrderItems = B.pending.albumOrderItems.filter(entry => {
    if(entry.identityKey !== key) return true;
    if(S.albumOrder[entry.album] && !S.albumOrder[entry.album].includes(t.id)) S.albumOrder[entry.album].push(t.id);
    return false;
  });
  persistPending();
}

/* ================= restore summary (first merge on this device) ================= */
function buildRestoreSummary(merged, ownLocal){
  const totalPlays = Object.values(merged.totals.counters.trackPlayCounts).reduce((a,b) => a+b, 0);
  const metals = Object.keys(merged.totals.achievements).length;
  // RF17: playlists no longer has one lastWrite value — defs' own key
  // count is the same "how many playlists does the merged account have"
  // number this summary always meant.
  const playlists = Object.keys(merged.itemWrites.playlistDefs || {}).length;
  const ownTracks = Object.values(ownLocal.trackPlayCounts || {}).reduce((a,b) => a+b, 0);
  return { totalPlays, newPlays: Math.max(0, totalPlays - ownTracks), metals, playlists };
}

/* ================= the two entry points ================= */
let initedUserId = null;

async function pullAndMergeBackup(){
  const client = getClient();
  if(!client) return { ok:false };
  const { data } = await client.auth.getUser();
  const uid = data && data.user && data.user.id;
  if(!uid) return { ok:false };
  await ensureDeviceId();
  await restorePending();
  B.overlaysRawCache = await overlaysRepo.all();
  const ownLocal = buildLocalState();
  const firstTime = S.backupRestoredFor !== uid;
  // A setting nobody has touched on a new device is only its default, so it
  // stays out of the first merge rather than tie with one that was chosen.
  if(firstTime){
    const stamps = S.backupUpdatedAt.prefs || {};
    Object.keys(ownLocal.prefs).forEach(k => {
      if(!stamps[k] && JSON.stringify(ownLocal.prefs[k]) === JSON.stringify(DEFAULT_PREFS[k])) delete ownLocal.prefs[k];
    });
  }
  const remoteRows = await fetchRemoteRows(client);
  // RF16 (docs/12_REFINE.md): bump this device's own Lamport counter to at
  // least as high as any seq it's just seen, *before* merging — so any edit
  // made after this pull (including ones applyMerged()/the caller's own
  // post-pull push might trigger) is guaranteed a strictly higher seq than
  // every stamp this device has ever observed, on any device, regardless of
  // either device's wall clock.
  const seenSeq = maxSeqAcross(remoteRows);
  if(seenSeq > S.backupSeq){
    S.backupSeq = seenSeq;
    await meta.put('backupSeq', S.backupSeq);
  }
  const merged = fromDocs(ownLocal, remoteRows);
  // reported the same way as a row that failed its checksum, so the Account
  // screen never says all is well about a backup this device left out
  if(merged.unreadableRows && !lastChecksumFailure) lastChecksumFailure = { message: 'A backup from another device couldn\u2019t be read and was skipped.' };
  // RF17: surfaced on the Account screen ("Another device has a newer
  // Miziki.") rather than acted on — this build simply leaves that row
  // out of the merge (fromDocs' own comment) rather than guessing at a
  // shape it doesn't understand yet.
  setStatus({ newerVersionSeen: !!merged.newerVersionSeen });
  await applyMerged(merged, ownLocal, client, uid, firstTime);
  if(firstTime){
    S.backupRestoredFor = uid;
    await meta.put('backupRestoredFor', uid);
    emit('restored', buildRestoreSummary(merged, ownLocal));
  }
  await pushBackup();
  return { ok:true };
}

export function scheduleBackupSync(delay){
  const client = getClient();
  if(!client) return;
  clearTimeout(B.timer);
  B.timer = setTimeout(runPush, delay == null ? BACKUP_DEBOUNCE_MS : delay);
}
export function flushBackupSync(){
  clearTimeout(B.timer);
  runPush();
}
export function pullBackupOnForeground(){
  runPull();
}

// RF18 (docs/12_REFINE.md), point 2: runPull now takes the same B.syncing
// gate runPush already had — pullAndMergeBackup() ends with its own
// trailing "await pushBackup()" (so a pull always leaves the server with
// this device's latest doc, not just whatever it had before the pull),
// and without a shared gate that trailing push could interleave with a
// separately-debounced runPush() call racing it for the very same row.
// Each caller queues its own kind of retry (B.again for a push requested
// mid-sync, B.againPull for a pull) rather than sharing one flag, so a
// push that arrives while a pull is running doesn't get silently merged
// into "just re-run whichever one finishes" — each still gets its own
// next turn once the lock clears.
async function runPush(){
  if(B.syncing){ B.again = true; return; }
  B.syncing = true;
  setStatus({ waiting: true });
  try{
    const r = await pushBackup();
    if(r.ok){
      B.backoffIdx = 0;
      setStatus({ backedUp: true, lastSyncedAt: Date.now(), waiting: false, lastError: null });
    } else {
      setStatus({ waiting: false });
    }
  }catch(e){
    const wait = BACKOFF[Math.min(B.backoffIdx++, BACKOFF.length - 1)];
    setStatus({ waiting: false, lastError: { message: (e && e.message) || String(e) } });
    clearTimeout(B.timer);
    B.timer = setTimeout(runPush, wait);
  }finally{
    B.syncing = false;
    releaseSyncQueue();
  }
}
async function runPull(){
  const client = getClient();
  if(!client) return;
  if(B.syncing){ B.againPull = true; return; }
  B.syncing = true;
  try{
    await pullAndMergeBackup();
    // RF19: a checksum failure during this pull is reported, not thrown —
    // the rest of the merge still proceeds with every other, verified row
    // — so it must survive this otherwise-unconditional "pull succeeded"
    // status update rather than being silently cleared by it.
    setStatus({ backedUp: true, lastSyncedAt: Date.now(), lastError: lastChecksumFailure });
  }catch(e){
    setStatus({ lastError: { message: (e && e.message) || String(e) } });
  }finally{
    B.syncing = false;
    releaseSyncQueue();
  }
}
function releaseSyncQueue(){
  if(B.again){ B.again = false; scheduleBackupSync(250); }
  if(B.againPull){ B.againPull = false; runPull(); }
}

/* ================= boot ================= */
export function initBackupSync(){
  const soc = getSocial();
  if(!soc || !soc.on) return;
  // SO2: a rating, note, note anchor or pin changed on this device
  soc.on('localEdit', noteSocialEdit);
  soc.on('status', s => {
    if(s.auth === 'ready'){
      getClient().auth.getUser().then(({ data }) => {
        const uid = data && data.user && data.user.id;
        if(uid && uid !== initedUserId){ initedUserId = uid; runPull(); }
      }).catch(() => {});
    } else if(s.auth === 'signedOut'){
      initedUserId = null;
      // RF18: S.deviceId is this browser install's own random id, not
      // scoped to whichever account is signed in -- a different account
      // signing in on the same device later reuses the same device_id,
      // against a completely different set of library_backup rows. The
      // row cache's own "unchanged since last seen" check only compares
      // updated_at per device_id, with no account in that key at all, so
      // it's cleared here rather than risk ever reusing a stale doc across
      // that boundary.
      B.rowCache = {}; rowCacheLoaded = false;
      meta.put('remoteRowCache', {}).catch(() => {});
      setStatus({ backedUp: false, lastSyncedAt: null, waiting: false, lastError: null });
    }
  });
  const now = soc.status();
  if(now.auth === 'ready'){
    getClient().auth.getUser().then(({ data }) => {
      const uid = data && data.user && data.user.id;
      if(uid){ initedUserId = uid; runPull(); }
    }).catch(() => {});
  }
}

export function getBackupStatus(){ return { ...B.status, deviceId: S.deviceId }; }

// RF25 point 3 (docs/12_REFINE.md): a device untouched for this long gets
// a "hasn't synced since... Remove it?" notice on the Account screen
// (src/profile/settings.js) rather than a silent server-side sweep.
export const STALE_DEVICE_MS = 365 * 24 * 60 * 60 * 1000;

export async function listBackupDevices(){
  const client = getClient();
  if(!client) return [];
  await ensureDeviceId();
  const { data, error } = await client.from(SCHEMA_TABLE)
    .select('device_id, device_label, updated_at, stale_notice_dismissed_at');
  if(error || !data) return [];
  return data.map(r => {
    const updatedAt = r.updated_at ? new Date(r.updated_at).getTime() : null;
    const isThisDevice = r.device_id === S.deviceId;
    const dismissedAt = r.stale_notice_dismissed_at ? new Date(r.stale_notice_dismissed_at).getTime() : null;
    return {
      deviceId: r.device_id, label: r.device_label || 'Unnamed device',
      updatedAt, isThisDevice,
      // Never the current device — it just synced to produce this very
      // list — and never once the user has already said "keep" for it.
      isStale: !isThisDevice && !dismissedAt && updatedAt != null && (Date.now() - updatedAt) > STALE_DEVICE_MS,
    };
  }).sort((a,b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

// The user tapped "Keep" on a stale-device notice — remember that choice
// so the notice doesn't ask again about this same device. A plain column
// update, not the put_library_backup() RPC (that RPC always replaces the
// whole doc/doc_seq for the *current* device's own row; this writes one
// column on a row that may well belong to a different, offline device,
// which library_backup_update's existing `user_id = auth.uid()` policy
// already allows with no new RPC needed).
export async function dismissStaleDeviceNotice(deviceId){
  const client = getClient();
  if(!client) return false;
  const { error } = await client.from(SCHEMA_TABLE)
    .update({ stale_notice_dismissed_at: new Date().toISOString() })
    .eq('device_id', deviceId);
  return !error;
}

// The user tapped "Remove" on a stale-device notice. Deletes that one
// device's whole library_backup row outright (never the current device's
// own row — src/profile/settings.js never offers this for isThisDevice).
export async function removeBackupDevice(deviceId){
  const client = getClient();
  if(!client) return false;
  const { error } = await client.from(SCHEMA_TABLE).delete().eq('device_id', deviceId);
  return !error;
}

/* ================= download my data ================= */
// Local data only — no account, no audio/images (step 06 spec point 5).
// Works fully signed out, which is why this lives separate from the
// account-fetching half below rather than one combined function.
export function collectLocalDownloadData(){
  const local = buildLocalState();
  return {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    local: {
      playlists: local.playlists,
      albumOrder: local.albumOrder,
      albumSort: local.albumSort,
      albumLookPref: local.albumLookPref,
      albumFormat: local.albumFormat,   // AU9 (docs/16_AUDIO.md §5)
      albumSplits: local.albumSplits,
      albumEditions: local.albumEditions,
      trackMarks: local.trackMarks,     // BM4 (docs/46_BOOKMARKS.md)
      // SO2 (docs/52_SOCIAL_OFF.md)
      albumRating: local.albumRating,
      albumSleeveNote: local.albumSleeveNote,
      albumNoteAnchor: local.albumNoteAnchor,
      pins: local.pins,
      prefs: local.prefs,
      profileName: local.profileName,
      trackPlayCounts: local.trackPlayCounts,
      // DA5 (docs/DAY_ARC.md) — the per-device counters behind the
      // listening-rhythm card (src/profile/rhythm-card.js), same class of
      // local data as trackPlayCounts just above
      phasePlayCounts: local.phasePlayCounts,
      albumPhaseCounts: local.albumPhaseCounts,
      sessionCounts: local.sessionCounts,
      metalEligibleSessions: local.metalEligibleSessions,
      trackMetalEligiblePlays: local.trackMetalEligiblePlays,
      trackLastPlayed: local.trackLastPlayed,
      albumLastPlayed: local.albumLastPlayed,
      albumFirstPlayed: local.albumFirstPlayed,
      rareUnlocked: local.rareUnlocked,
      // PRESSINGS_110 PR7 (docs/PRESSINGS_110.md §8)
      zoetropeUnlocked: local.zoetropeUnlocked,
      zoetropeDayProgress: local.zoetropeDayProgress,
      achievements: local.achievements,
      collection: local.collection,
      // ST4 (docs/32_SHELF_AND_TURNTABLES.md)
      turntablesFound: local.turntablesFound,
      turntableProgress: local.turntableProgress,
      roomsFound: local.roomsFound,
      roomDays: local.roomDays,
      firstEverPlayedAt: local.firstEverPlayedAt,
      pressingLuck: local.pressingLuck,   // PC2 (docs/76_PRESSINGS_388.md)
      sealedIds: local.sealedIds,
      historyClearedAt: local.historyClearedAt,
      overlays: local.overlaysRaw,
    },
  };
}
export async function collectDownloadData(){
  const out = collectLocalDownloadData();
  const client = getClient();
  if(!client) return out;
  const { data: userData } = await client.auth.getUser();
  const uid = userData && userData.user && userData.user.id;
  if(!uid) return out;
  const soc = getSocial();
  const [profileRes, cratePage, followingRes, diggingRes, backupRows, spinningRows, creditRows, rhythmRes] = await Promise.all([
    soc.getMyProfile(),
    soc.crate(uid, { limit: 500 }),
    soc.listFollowing(),
    soc.listDigging(),
    client.from(SCHEMA_TABLE).select('device_id, device_label, schema_version, updated_at'),
    // RF25 point 4 (docs/12_REFINE.md): every server column added since
    // step 08.
    // RLS (spinning_select) only ever returns a non-expired row, same as
    // any other reader -- usually nothing, which is the honest answer
    // for "what's in now_spinning right now."
    client.from('now_spinning').select('track_title, phase, started_at, expires_at').eq('user_id', uid),
    client.from('release_credits').select('release_id, person_name_norm, role').eq('user_id', uid),
    // The profiles table doesn't give this column out, not even your own.
    soc.getListeningRhythm(uid),
  ]);
  out.account = {
    email: userData.user.email || null,
    profile: profileRes.ok && profileRes.profile
      ? { ...profileRes.profile, listening_rhythm: (rhythmRes.ok && rhythmRes.rhythm) || null } : null,
    crate: cratePage.ok ? cratePage.items : [],
    following: followingRes.ok ? followingRes.following : [],
    diggingList: diggingRes.ok ? diggingRes.items : [],
    backupDevices: (backupRows && backupRows.data) || [],
    nowSpinning: (spinningRows && spinningRows.data && spinningRows.data[0]) || null,
    releaseCredits: (creditRows && creditRows.data) || [],
  };
  return out;
}
