/* ================= adverts in a file's comment (docs/72_GATEFOLD_CREDITS.md, GC3) =================
   Some files come with an advert for whatever they were downloaded with
   written into the comment tag, where liner notes also live. Pure: text in,
   text out, and the file's own comment never changes.

   Only a line that plainly advertises a downloader goes. The words
   "download", "bot", "Spotify" or a web address alone are never enough,
   since real notes use them too (Bandcamp writes "Visit
   https://name.bandcamp.com" into every file). */
const SERVICES = /\b(?:spotify|apple music|youtube(?: music)?|deezer|tidal|qobuz|soundcloud|amazon music|yandex music|vk music)\b/gi;
const BOT = /\bbots?\b/i;
const BOT_HANDLE = /(?:@|\bt\.me\/)\w*bot\b/i;
const TELEGRAM = /\bt\.me\/|\btelegram\b/i;
const PITCH = /\ball[ -]in[ -]one\b|\beasy[ -]to[ -]use\b|\bdownload(?:s|er|ing)?\b/i;
const MUSIC_FILES = /\bdownload(?:ed|er|s|ing)?\b[^.!?]{0,40}\b(?:music|songs?|tracks?|albums?|mp3s?|flacs?)\b|\b(?:free|latest)\s+(?:mp3s?|flacs?)\b/i;
const FROM_SITE = /^\W*(?:downloaded|ripped|shared|uploaded)\s+(?:from|by|at|via|with)\s+(?:https?:\/\/|www\.)?[\w-]+(?:\.[\w-]+)+\S*\W*$/i;
const STORE = /\b(?:bandcamp|beatport|qobuz|7digital|hdtracks|junodownload|bleep|boomkat|prostudiomasters)\.\w/i;
const LONGEST = 400;   // an advert is short; anything longer is left alone

export function isAdvert(text){
  const s = String(text || '').trim();
  if(!s || s.length > LONGEST) return false;
  if(BOT_HANDLE.test(s)) return true;
  const services = new Set((s.match(SERVICES) || []).map(x => x.toLowerCase())).size;
  if(BOT.test(s) && services && (services > 1 || PITCH.test(s))) return true;
  if(TELEGRAM.test(s) && MUSIC_FILES.test(s)) return true;
  return FROM_SITE.test(s) && !STORE.test(s);
}

// One paragraph of a comment without its adverts, '' when that's all it
// was. Lines are judged one at a time, so an advert under real notes takes
// only itself away.
export function withoutAdverts(paragraph){
  const text = String(paragraph || '');
  const lines = text.split(/\r?\n/);
  const kept = lines.filter(l => !isAdvert(l));
  if(kept.length < lines.length) return kept.join('\n').trim();
  return text;
}
