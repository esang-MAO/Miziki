/* SV4 (docs/78_SEASON_VIDEOS.md): a song under the season's or the year's
   video, from the files on this phone. Which songs are offered, which part
   of each plays and when, and the sound itself.

   The sound is a path of its own: it is mixed away from the speakers, and
   never touches S.source, play() or pause(), so a song already playing goes
   on playing and stays out of the video. Nothing here counts as a play.

   audio/engine.js's two functions are handed to loadSong(), so this file
   stays out of the app's import cycle. */
import { S } from '../state.js';
import { trackGainDb, clampGainDbForPeak } from '../audio/loudness.js';
import { tracks as trackStore } from '../storage/repo.js';
import { albumKey } from '../library/album-key.js';
import { trackIdentityKey } from '../record-art/tiers.js';

const MOST_CHOICES = 8;
const LONGEST_SONG = 13 * 60;      // seconds: a longer one decodes to more than a phone should hold for this
const MIX_RATE = 48000;
const FADE_IN = .6, FADE = 1.2;    // seconds; FADE is also how long two songs overlap at a flip
const LEAD_IN = 5;                 // before the hook, as the crate's preview does

// can this browser put sound in a recording at all
export function canRecordSong(g = globalThis){
  const AC = g.AudioContext || g.webkitAudioContext;
  return !!(AC && AC.prototype && typeof AC.prototype.createMediaStreamDestination === 'function' && g.MediaStream);
}

const onThisPhone = t => !!(t && t.tags && (t.stored || t.blob) && !(t.duration > LONGEST_SONG));

// The songs to choose from, for a season or a year ({songKeys, records} from
// profile/season-share.js): its most played first, then the most played ones
// from its records. Only songs whose file is on this phone.
export function songChoices({ songKeys = [], records = [] }, most = MOST_CHOICES){
  const here = S.tracks.filter(onThisPhone), byKey = new Map();
  here.forEach(t => { const k = trackIdentityKey(t); if(!byKey.has(k)) byKey.set(k, t); });
  const ids = new Set(records.map(r => r.albumId)), plays = t => S.trackPlayCounts[trackIdentityKey(t)] || 0;
  const rest = [...byKey.values()].filter(t => ids.has(albumKey(t))).sort((a, b) => plays(b) - plays(a));
  return [...new Set(songKeys.map(k => byKey.get(k)).filter(Boolean).concat(rest))].slice(0, most);
}

// One song for each season of a year, no song twice where it can be helped.
// A season with none here carries on with the one before. Null when that
// leaves fewer than two songs, which is only one song after all.
export function seasonSongs(seasons){
  const used = new Set();
  const own = seasons.map(season => {
    const songs = songChoices(season), song = songs.find(t => !used.has(t)) || songs[0] || null;
    used.add(song);
    return song;
  });
  own.forEach((song, i) => { if(!song) own[i] = own[i - 1] || own.find(Boolean) || null; });
  return new Set(own).size > 1 ? own : null;
}

// When each song sounds: `cuts` are the seconds a new one comes in, the
// first at 0. The old song fades under the new one. The same song twice in
// a row just goes on.
export function songParts(songs, cuts, seconds){
  const parts = [];
  songs.forEach((track, i) => { if(!parts.length || parts.at(-1).track !== track) parts.push({ track, at: cuts[i] || 0 }); });
  return parts.map((p, i) => Object.assign(p, { lasts: (parts[i + 1] ? parts[i + 1].at + FADE : seconds) - p.at }));
}

// where in the song to start, for `lasts` seconds of it: a little before the
// part Miziki found when it was added, and never so late that it runs out
export function songStart(details, duration, lasts){
  const d = details || {}, head = d.headSilenceSec > 0 ? d.headSilenceSec : 0;
  const from = typeof d.hookStart === 'number' ? d.hookStart - Math.min(LEAD_IN, lasts / 4) : 0;
  return Math.max(0, Math.min(Math.max(head, from), duration - lasts));
}

const songError = why => Object.assign(new Error(why), { name: 'SongError' });
const inTime = (work, ms) => Promise.race([work, new Promise((_r, no) => setTimeout(() => no(songError('no sound')), ms))]);

// the level the player itself would give the song, so two songs match
function levelOf({ details }){
  const g = trackGainDb(details), l = details && details.loudness, rg = details && details.replayGain;
  if(g === null) return 1;
  const peak = rg && typeof rg.trackPeak === 'number' ? rg.trackPeak : l && Number.isFinite(l.truePeakDb) ? 10 ** (l.truePeakDb / 20) : null;
  return 10 ** (clampGainDbForPeak(g, peak) / 20);
}

// What the sheet lists: {label, by, songs}. A year's first choice is each
// season's own song, changing as the record turns over.
export function songMenu(data){
  const own = data.seasons && seasonSongs(data.seasons);
  return (own ? [{ label: 'Each season’s own', by: '', songs: own }] : [])
    .concat(songChoices(data).map(t => ({ label: t.tags.title, by: t.tags.artist || '', songs: [t] })));
}

// The whole of a video's sound, finished: each part's song read from this
// phone, one at a time, and mixed with its fades into one stereo buffer as
// long as the video. Call it from a tap: iOS lets sound start only then.
// Rejects with a SongError.
export async function mixSong(parts, seconds, { ensureContext, decodeAudioFile }){
  try{
    await inTime(ensureContext(), 6000);
    const ctx = new globalThis.OfflineAudioContext(2, Math.ceil(seconds * MIX_RATE), MIX_RATE);
    for(const { track, at, lasts } of parts){
      let whole = track.buffer;
      if(!whole){
        const blob = track.blob || await trackStore.audio(track.id);
        if(!blob) throw songError('no file');
        whole = await decodeAudioFile(await blob.arrayBuffer());
      }
      const from = songStart(track.details, whole.duration, lasts), level = levelOf(track), end = at + Math.min(lasts, whole.duration - from);
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = excerpt(ctx, whole, from, lasts);
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(level, at + (at ? FADE : FADE_IN));
      gain.gain.setValueAtTime(level, Math.max(at + FADE, end - FADE));
      gain.gain.linearRampToValueAtTime(0, Math.max(at + FADE + .01, end));
      source.connect(gain).connect(ctx.destination);
      source.start(at);
    }
    const mixed = await ctx.startRendering();
    if(!mixed.getChannelData(0).some(v => v)) throw songError('the song came out silent');
    return mixed;
  }catch(e){ throw e && e.name === 'SongError' ? e : songError(String(e && e.message)); }
}

// only the seconds that are needed, so the whole song can be let go
function excerpt(ctx, buffer, from, lasts){
  const rate = buffer.sampleRate, first = Math.floor(from * rate), n = Math.max(1, Math.min(Math.ceil(lasts * rate), buffer.length - first));
  const out = ctx.createBuffer(buffer.numberOfChannels, n, rate);
  for(let c = 0; c < buffer.numberOfChannels; c++) out.copyToChannel(buffer.getChannelData(c).subarray(first, first + n), c);
  return out;
}

// that sound for recordClip(), which needs it live: {tracks, start(), stop(),
// running()}
export function liveSound(mixed){
  const ctx = S.ctx, dest = ctx.createMediaStreamDestination(), source = ctx.createBufferSource();
  source.buffer = mixed;
  source.connect(dest);
  return {
    tracks: dest.stream.getAudioTracks(),
    running: () => ctx.state === 'running',
    start: () => source.start(),
    stop(){
      try{ source.stop(); }catch(_e){} // not started, or already over -- expected, not logged
      source.disconnect();
      dest.stream.getTracks().forEach(t => t.stop());
    },
  };
}
