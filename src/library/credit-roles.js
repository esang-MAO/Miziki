/* ================= what a credit says someone did (docs/72_GATEFOLD_CREDITS.md, GC4) =================
   Some stores' files put everyone in the PERFORMER tag with their job run
   together in front of the name: "backgroundvocalist/Valentine Coker",
   "coproducer/Baby Keem", "aandrcoordinator/...". This reads that label, or
   a job written after a name, into the role it means, and says which of the
   credits page's groups a role belongs in and which role comes first.
   Pure. */

const WORDS = new Map(('additional assistant associate associated executive chief lead main primary featured guest background backing co '
  + 'original live first second third immersive atmos surround digital studio sound audio art creative musical music tape stage film score '
  + 'vocal vocals vocalist voice voices rap rapper choir choral chorus children string strings horn horns brass woodwind woodwinds reed orchestra '
  + 'orchestral rhythm drum drums beat beats beatmaker body spoken word words lyric lyrics song adlib adlibs of and for by '
  + 'producer production engineer engineering mixer mixing mix mastering masterer master recording editor editing edit arranger arrangement arrangements '
  + 'composer lyricist writer songwriter songwriting author conductor orchestrator programmer programming coordinator coordination manager management '
  + 'director supervisor administrator technician operator personnel publisher artist performer singer soloist narrator speaker instrumentalist '
  + 'instruments instrument ensemble band group member contractor designer design photographer photography remixer remix sampler sampling samples '
  + 'sequencer sequencing loops scratches scratching turntables turntablist concertmaster effects noise field recordings '
  + 'guitar guitars guitarist bass bassist drummer piano pianist keyboard keyboards keyboardist keys synthesizer synthesizers synth synths organ organist '
  + 'percussion percussionist violin violins violinist viola violas violist cello cellos cellist double upright acoustic electric trumpet trumpeter '
  + 'trombone trombonist saxophone saxophonist sax tenor alto baritone soprano flute flutist flautist flugelhorn clarinet clarinetist oboe bassoon french '
  + 'tuba harp harpist harmonica accordion banjo mandolin ukulele sitar tabla conga congas bongos cajon marimba vibraphone xylophone glockenspiel bell '
  + 'bells handclaps claps whistle rhodes hammond wurlitzer clavinet mellotron moog talk box vocoder shaker tambourine timpani pedal steel slide lap solo')
  .split(' ').map(w => [w, w]));
WORDS.set('aandr', 'A&R').set('dj', 'DJ').set('mc', 'MC').set('fx', 'FX');
const LONGEST_WORD = Math.max(...[...WORDS.keys()].map(w => w.length));

// One name for a job that files spell several ways.
const SAME = new Map();
const same = (roles, spellings) => spellings.split(' ').forEach(s => SAME.set(s, roles));
same(['Composer'], 'composer musiccomposer');
same(['Lyricist'], 'lyricist lyrics author writer lyricswriter');
same(['Composer', 'Lyricist'], 'composerlyricist lyricistcomposer');
same(['Songwriter'], 'songwriter songwriting');
same(['Producer'], 'producer production recordproducer musicproducer');
same(['Arranger'], 'arranger arrangement arrangements');
same(['Conductor'], 'conductor');
same(['Engineer'], 'engineer engineering');
same(['Mixer'], 'mixer mixing mix mixengineer mixingengineer');
same(['Mastering engineer'], 'masterer masteringengineer');
same(['Remixer'], 'remixer remix');
same(['Performer'], 'performer associatedperformer artist mainartist primaryartist recordingartist');
same(['Featured'], 'featured featuring featuredartist');
same(['Background vocalist'], 'backgroundvocalist backgroundvocals backgroundvocal backingvocalist backingvocals backingvocal');
same(['Vocals'], 'vocals vocal vocalist');
same(['Lead vocals'], 'leadvocals leadvocal leadvocalist');

const squash = s => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z]/g, '');

// "additionalproducer" -> ['additional', 'producer'], or null when it isn't
// made of words we know.
function wordsIn(s){
  const dead = new Set();
  const from = i => {
    if(i === s.length) return [];
    if(dead.has(i)) return null;
    for(let n = Math.min(LONGEST_WORD, s.length - i); n > 1; n--){
      const w = WORDS.get(s.slice(i, i + n));
      const rest = w && from(i + n);
      if(rest) return [w, ...rest];
    }
    dead.add(i);
    return null;
  };
  return s ? from(0) : null;
}
const sentence = s => s.charAt(0).toUpperCase() + s.slice(1);
const spelled = words => sentence(words.join(' ').replace(/\bco /g, 'co-'));

// A label is one run of letters straight in front of a slash and a name.
const LABEL = /^\s*([A-Za-z][A-Za-z&]*)\/\s*(?=\S)/;
// {roles, name} for "coproducer/Baby Keem", or null for a name with no label
// ("AC/DC"). A job we have no words for still counts when it's written the
// way these labels are: small letters, then a name that isn't.
export function labelled(text){
  const m = LABEL.exec(String(text || ''));
  if(!m) return null;
  const key = squash(m[1]), name = text.slice(m[0].length).trim();
  const words = SAME.has(key) ? null : wordsIn(key);
  if(SAME.has(key)) return {roles: SAME.get(key), name};
  if(words) return {roles: [spelled(words)], name};
  if(/^[a-z]{4,}$/.test(m[1]) && !/^[a-z]/.test(name)) return {roles: [sentence(m[1])], name};
  return null;
}

// The roles a file names after a name ("bass", "Mixing Engineer", "guitar,
// producer"). What someone played keeps the file's own wording.
export function rolesNamed(text){
  const out = [];
  String(text || '').split(/\s*[,;]\s*/).map(s => s.trim()).filter(Boolean).forEach(raw => {
    const key = squash(raw), known = SAME.get(key);
    if(known && (roleGroup(known[0]) !== 'played' || known[0] === 'Performer' || known[0] === 'Featured')){ out.push(...known); return; }
    const words = wordsIn(key);
    const runTogether = words && words.length > 1 && !/\s/.test(raw);
    out.push(words && (runTogether || roleGroup(raw) !== 'played') ? spelled(words) : raw);
  });
  return [...new Set(out)];
}

// The three groups the credits page shows people in.
export const ROLE_GROUPS = [['made', 'Made it'], ['played', 'Played on it'], ['board', 'Behind the board']];
const OFFICE = /coordinat|manag|administrat|a&r|personnel|supervis|publish|photo|design|contractor|technician|operator/i;
const MUSIC_DIRECTOR = /(?:music|musical|choir|vocal|string|orchestra)\w* director/i;
const MADE = /produc|compos|lyric|writer|songwriting|author|arrang|conduct|orchestrat|librett/i;
const BOARD = /\bmaster|mix|engineer|record(?:ed|ing)|tracking|\bedit|\bdirector/i;
export function roleGroup(role){
  const r = role || '';
  if(OFFICE.test(r)) return 'board';
  if(MADE.test(r) || MUSIC_DIRECTOR.test(r)) return 'made';
  return BOARD.test(r) ? 'board' : 'played';
}
// Which kind of tie counts most: who produced it, then who played on it,
// then who wrote it, then who recorded or mixed it.
export function roleRank(role){
  if(role === 'Producer') return 0;
  const g = roleGroup(role);
  if(g === 'made' && /producer/i.test(role)) return 0.5;
  return g === 'played' ? 1 : g === 'made' ? 2 : 3;
}

// A role inside a sentence: "co-producer", but "MC", "A&R coordinator" and
// an instrument as the file names it ("Hammond B3") keep their capitals.
export function roleInSentence(role){
  const r = String(role || '');
  return /^[A-Z][a-z]/.test(r) && r.slice(1) === r.slice(1).toLowerCase() && wordsIn(squash(r)) ? r.charAt(0).toLowerCase() + r.slice(1) : r;
}

// "Producer, composer", "Keys, backing vocals"
export function rolesLine(roles){
  const line = roles.map((r, i) => i ? roleInSentence(r) : r).join(', ');
  return line.charAt(0).toUpperCase() + line.slice(1);
}
