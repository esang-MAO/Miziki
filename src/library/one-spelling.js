/* ================= one person, one spelling (docs/72_GATEFOLD_CREDITS.md, GC6) =================
   Files spell one person several ways: "Duval Timothy" produced a song that
   "Duval Kojo Bankole Timothy" wrote. Ken, Dec 25: "A person spelled two
   ways should just show one spelling (full name)". This works out which
   names are one person, and the fullest way each is written.

   Two names are the same person when both are credited on one record and
   - every word of the shorter is in the longer, in order, and they share a
     first or a last name ("Jason Pounds", "Jason Kevin Pounds"; "Kendrick
     Lamar", "Kendrick Lamar Duckworth"); an initial stands for a name when
     the last names match ("D. Natche", "Dacoury Dahi Natche");
   - or one is a single word that starts the other, both on one song, and
     nobody else in the library starts with it ("Sampha", "Sampha Sisay").
   They stay apart when:
   - they never share a record ("John Adams", "John Luther Adams");
   - both have records of their own here;
   - the shorter could be two different people ("J. Pounds" beside Jason and
     John Pounds);
   - one song credits an initial and the name it could stand for with the
     same job, side by side;
   - only one is a Jr., or either is a band, an orchestra or two people.
   Pure. */

const GROUP = /[&,/+]|^the\s|\b(?:and|with|band|orchestra|orchestre|philharmonic|symphony|ensemble|quartet|quintet|sextet|trio|duo|choir|chorus|singers|strings|horns|brass|section|crew|gang|brothers|sisters|boys|girls|family|friends|collective|music|records|recordings|productions?|studios?|publishing|entertainment|various|unknown)\b/i;
const SUFFIX = /^(?:jr|junior|sr|senior|ii|iii|iv)$/;

// A name's words, or null for one that isn't a person's.
function wordsOf(name, key){
  if(GROUP.test(name)) return null;
  const all = key.split(' ').filter(Boolean);
  const words = all.filter(w => !SUFFIX.test(w));
  return words.length ? {words, suffix: all.filter(w => SUFFIX.test(w)).join(' ')} : null;
}

const long = w => [...w].length > 1;
const stands = (x, y) => x === y || (!long(x) && y.startsWith(x)) || (!long(y) && x.startsWith(y));
const inOrder = (a, b, i = 0, j = 0) => i === a.length
  || (b.length - j >= a.length - i && ((stands(a[i], b[j]) && inOrder(a, b, i + 1, j + 1)) || inOrder(a, b, i, j + 1)));

// 'full' when the shorter name's own words are all in the longer, 'initial'
// when an initial had to stand for one, '' when they're different names.
// Names of one word are the caller's to weigh.
function sameName(a, b){
  if(a.suffix !== b.suffix) return '';
  const [s, l] = a.words.length <= b.words.length ? [a.words, b.words] : [b.words, a.words];
  if(s.length < 2 || !inOrder(s, l)) return '';
  const first = s[0] === l[0] && long(s[0]), last = s.at(-1) === l.at(-1) && long(s.at(-1));
  if(s.every(w => l.includes(w))) return first || last ? 'full' : '';
  return last && stands(s[0], l[0]) ? 'initial' : '';
}

const weight = p => [p.words.filter(long).length, p.words.length, p.key.length];
function fuller(a, b){
  const x = weight(a), y = weight(b);
  for(let i = 0; i < 3; i++) if(x[i] !== y[i]) return x[i] > y[i] ? a : b;
  return a.key > b.key ? a : b;
}
const shares = (a, b) => { const [s, l] = a.size < b.size ? [a, b] : [b, a]; for(const x of s) if(l.has(x)) return true; return false; };

// names: Map(nameKey -> {name, artist: has records of their own, records:
// Set, songs: Set, jobs: Set("song|role")}). Answers Map(nameKey -> the key
// of the same person's fullest name), for the names that have a fuller one.
export function fullerNames(names){
  const byRecord = new Map(), starts = new Map();
  names.forEach((n, key) => {
    const w = wordsOf(n.name, key);
    if(!w) return;
    const p = {key, ...w, ...n};
    n.records.forEach(r => { if(!byRecord.has(r)) byRecord.set(r, []); byRecord.get(r).push(p); });
    if(w.words.length > 1){ if(!starts.has(w.words[0])) starts.set(w.words[0], []); starts.get(w.words[0]).push(p); }
  });
  const isOne = (a, b) => {
    if(a.artist && b.artist) return false;
    const how = sameName(a, b);
    if(how) return how === 'full' || !shares(a.jobs, b.jobs);
    const [s, l] = a.words.length < b.words.length ? [a, b] : [b, a];
    return s.words.length === 1 && l.words.length > 1 && s.suffix === l.suffix && s.words[0] === l.words[0] && s.words[0].length > 3
      && shares(s.songs, l.songs) && !shares(s.jobs, l.jobs)
      && starts.get(l.words[0]).every(o => o === l || sameName(o, l));
  };
  const fits = new Map(), done = new Set();   // short key -> every fuller name it could be
  byRecord.forEach(people => {
    // only names that share a first letter or a last name can match
    const near = new Map();
    people.forEach(p => new Set(['^' + p.words[0][0], p.words.at(-1)]).forEach(k => { if(!near.has(k)) near.set(k, []); near.get(k).push(p); }));
    near.forEach(list => {
      for(let i = 0; i < list.length; i++) for(let j = i + 1; j < list.length; j++){
        const a = list[i], b = list[j], pair = a.key < b.key ? a.key + '|' + b.key : b.key + '|' + a.key;
        if(done.has(pair)) continue;
        done.add(pair);
        if(!isOne(a, b)) continue;
        const l = fuller(a, b), s = l === a ? b : a;
        if(!fits.has(s.key)) fits.set(s.key, []);
        fits.get(s.key).push(l);
      }
    });
  });
  const next = new Map();
  fits.forEach((list, key) => {
    if(list.every((a, i) => list.slice(i + 1).every(b => sameName(a, b)))) next.set(key, list.reduce(fuller).key);
  });
  const out = new Map();
  next.forEach((k, key) => { while(next.has(k)) k = next.get(k); out.set(key, k); });
  return out;
}

// The best of several spellings of the same letters ("SAM DEW", "Sam Dew",
// "Tassia Reis", "Tássia Reis"): one with its accents, then one not all in
// capitals, then the one used most. counts: Map(spelling -> times).
export function bestSpelling(counts){
  const rank = s => [/[^\p{ASCII}]/u.test(s.normalize('NFC')) ? 1 : 0, s === s.toUpperCase() || s === s.toLowerCase() ? 0 : 1, counts.get(s)];
  return [...counts.keys()].reduce((a, b) => {
    const x = rank(a), y = rank(b);
    for(let i = 0; i < 3; i++) if(x[i] !== y[i]) return x[i] > y[i] ? a : b;
    return a;
  });
}
