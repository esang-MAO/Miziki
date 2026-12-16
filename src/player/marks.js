/* ================= marks in long tracks =================
   BM1 (docs/46_BOOKMARKS.md): "Mark this spot" on a track 10 minutes or
   longer saves the position, so a DJ mix or a live set can be found again.
   This module is the store and nothing else: the player's menu rows, the
   numbered tags above the bar (BM2), the Marks list and the dots on the
   record (BM3) all read and write through these functions.

   S.trackMarks is {identityKey: {at: [whole seconds, ascending], updatedAt}}
   -- keyed by trackIdentityKey() (artist, album, title), never the file id,
   so a re-added file finds its marks again (decision 15). Removing a track's
   last mark leaves {at: null, updatedAt} rather than deleting the key: BM4's
   backup merge reads that as the tombstone (decision 16). Saved under
   `trackMarks` in the meta store by saveMeta(). BM4: every change stamps
   S.backupUpdatedAt.trackMarks[key] through touchBackupKey(), so the
   account backup merges marks per track, last write wins.

   Pure apart from S: nothing here saves. A caller that changes marks calls
   queueSave() itself (storage/meta.js), which keeps this module out of the
   app's large import cycle.

   A mark is a position in the track ("23:41" is 23 minutes 41 seconds in),
   never a time of day (decision 8). */
import { S, touchBackupKey } from '../state.js';
import { trackIdentityKey } from '../record-art/tiers.js';

export const LONG_TRACK_SEC = 600;     // decision 6: 10 minutes or longer
export const MARK_NEAR_SEC = 2;        // decision 9: a second mark this close isn't added
export const MAX_MARKS = 20;           // decision 9

export function isLongTrack(t){
  return !!t && Number.isFinite(t.duration) && t.duration >= LONG_TRACK_SEC;
}

function keyFor(t){ return t && t.tags ? trackIdentityKey(t) : null; }

function storedSeconds(key){
  const entry = key && S.trackMarks ? S.trackMarks[key] : null;
  return entry && Array.isArray(entry.at) ? entry.at : [];
}

// decision 7: numbered from 1 in time order, so a new or removed mark
// renumbers the rest.
export function marksFor(t){
  return storedSeconds(keyFor(t)).map((at, i) => ({ n: i + 1, at }));
}

export function marksAtLimit(t){ return storedSeconds(keyFor(t)).length >= MAX_MARKS; }

function writeSeconds(key, seconds){
  if(!S.trackMarks) S.trackMarks = {};
  S.trackMarks[key] = { at: seconds.length ? seconds : null, updatedAt: Date.now() };
  touchBackupKey('trackMarks', key);
}

// Returns {added, mark}; save when added is true. a mark within MARK_NEAR_SEC of an existing one is
// that existing mark (added:false), so the caller can still confirm it.
// At MAX_MARKS nothing is added and mark is null.
export function addMark(t, sec){
  const key = keyFor(t);
  if(!key || !isLongTrack(t) || !Number.isFinite(sec)) return { added:false, mark:null };
  const at = Math.max(0, Math.min(Math.floor(t.duration), Math.round(sec)));
  const seconds = storedSeconds(key);
  const near = seconds.findIndex(s => Math.abs(s - at) <= MARK_NEAR_SEC);
  if(near >= 0) return { added:false, mark:{ n: near + 1, at: seconds[near] } };
  if(seconds.length >= MAX_MARKS) return { added:false, mark:null };
  const next = seconds.concat(at).sort((a, b) => a - b);
  writeSeconds(key, next);
  return { added:true, mark:{ n: next.indexOf(at) + 1, at } };
}

// n is the mark's number as shown (1-based). Returns whether one went;
// save when it did.
export function removeMark(t, n){
  const key = keyFor(t);
  const seconds = storedSeconds(key);
  if(!key || !Number.isInteger(n) || n < 1 || n > seconds.length) return false;
  writeSeconds(key, seconds.filter((_s, i) => i !== n - 1));
  return true;
}

// Deleting a track drops its marks (decision 15), unless another file in
// the library still has the same identity. "Forget library" never calls
// this, so a re-add reconnects them. Returns whether anything went.
export function dropMarksForDeleted(removedTracks, survivingTracks){
  if(!S.trackMarks) return false;
  const keep = new Set((survivingTracks || []).map(keyFor));
  let changed = false;
  (removedTracks || []).forEach(t => {
    const key = keyFor(t);
    if(key && !keep.has(key) && S.trackMarks[key]){
      delete S.trackMarks[key];
      touchBackupKey('trackMarks', key);   // BM4: the stamp with no value is the tombstone
      changed = true;
    }
  });
  return changed;
}

