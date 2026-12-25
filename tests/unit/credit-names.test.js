// GC1 (docs/72_GATEFOLD_CREDITS.md): reading a combined credit into its people.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const { S } = await import('../../src/state.js');
const { creditReader, _resetCreditNames } = await import('../../src/library/credit-names.js');

const details = o => Object.assign({ composers: [], lyricists: [], producers: [], conductors: [], arrangers: [],
  engineers: [], mixers: [], remixers: [], performers: [] }, o);
const tr = (artist, d = {}, album = artist) => ({ tags: { artist, albumArtist: artist, album, title: 't' }, details: details(d) });
const writes = (...composers) => tr('Someone', { composers });

beforeEach(() => { S.albumSplits = {}; S.albumEditions = {}; _resetCreditNames(); });
const read = (raw, ...tracks) => { S.tracks = tracks; return creditReader()(raw); };

test('the credits from Ken\'s screenshot: eight people, the artist spelled as the Artists list spells them', () => {
  const composers = ['Bebe', 'Bebe & Felipe Salvego', 'Bebe & Tássia Reis', 'Bebe & Machado & Lio Soares & Lay', 'Bebe & Brisa Flow', 'Bebe & Felipe Salvego & Marissol Mwaba'];
  const performers = ['author/Bebe', 'author/Bebe & author/Tássia Reis', 'author/Bebe & author/Machado & author/Lio Soares & author/Lay',
    'author/Bebe & author/Brisa Flow', 'author/Bebe & author/Marissol Mwaba'];
  S.tracks = [tr('Bebé', { composers, performers: performers.map(name => ({ name, role: '' })) })];
  const r = creditReader();
  assert.deepEqual([...new Set([...composers, ...performers].flatMap(r))],
    ['Bebé', 'Felipe Salvego', 'Tássia Reis', 'Machado', 'Lio Soares', 'Lay', 'Brisa Flow', 'Marissol Mwaba']);
});

test('a tag that labels each name is split with nothing else to go on', () => {
  assert.deepEqual(read('author/Ade & author/Bisi', writes('author/Ade & author/Bisi')), ['Ade', 'Bisi']);
  assert.deepEqual(read('author/Ade', writes('author/Ade')), ['Ade']);
  assert.deepEqual(read('AC/DC', writes('AC/DC')), ['AC/DC']);
});

test('a name with no sign of separate people stays whole', () => {
  for(const name of ['Earth, Wind & Fire', 'Simon & Garfunkel', 'Lennon & McCartney', 'Crosby, Stills, Nash & Young', 'Bach, Johann Sebastian'])
    assert.deepEqual(read(name, writes(name)), [name]);
  assert.deepEqual(read('Simon & Garfunkel', writes('Simon & Garfunkel', 'Paul Simon')), ['Simon & Garfunkel']);
});

test('an artist in the library stays whole, alone or inside a longer credit', () => {
  assert.deepEqual(read('TiRon & Ayomari', tr('TiRon & Ayomari'), writes('TiRon', 'Ayomari')), ['TiRon & Ayomari']);
  assert.deepEqual(read('Tiron & Ayomari & Bebe', tr('TiRon & Ayomari'), writes('Bebe')), ['TiRon & Ayomari', 'Bebe']);
});

test('a backing band stays with its singer, even when the singer is credited alone', () => {
  assert.deepEqual(read('Bob Marley & The Wailers', writes('Bob Marley')), ['Bob Marley & The Wailers']);
  assert.deepEqual(read('Bebe & Bob Marley & The Wailers', writes('Bebe')), ['Bebe', 'Bob Marley & The Wailers']);
  assert.deepEqual(read('Bebe & La Lupe', writes('Bebe', 'La Lupe')), ['Bebe', 'La Lupe'], 'unless what follows is credited by itself');
});

test('commas: one known name isn\'t enough for "Last, First"', () => {
  assert.deepEqual(read('Bach, Johann Sebastian', writes('Bach')), ['Bach, Johann Sebastian']);
  assert.deepEqual(read('Ade, Bisi', writes('Ade', 'Bisi')), ['Ade', 'Bisi']);
  assert.deepEqual(read('Ade, Bisi & Chidi', writes('Ade')), ['Ade', 'Bisi', 'Chidi']);
  assert.deepEqual(read('Sammy Davis, Jr. & Ade', writes('Ade')), ['Sammy Davis, Jr.', 'Ade']);
});

test('names with no Latin letters are told apart, and empty text is nobody', () => {
  assert.deepEqual(read('雨の音 & 星', writes('雨の音')), ['雨の音', '星']);
  assert.deepEqual(read('', writes()), []);
  assert.deepEqual(read('Ade & ', writes('Ade & ')), ['Ade']);
});

test('GC5: the lists of full names from Ken\'s screenshots are separate people', () => {
  assert.deepEqual(read('Daniel Tannenbaum, Jason Pounds, Kendrick Lamar Duckworth', writes()), ['Daniel Tannenbaum', 'Jason Pounds', 'Kendrick Lamar Duckworth']);
  assert.deepEqual(read('Dacoury Dahi Natche, Jason Kevin Pounds', writes()), ['Dacoury Dahi Natche', 'Jason Kevin Pounds']);
  assert.deepEqual(read('Duval Timothy & Sam Dew & Bill K. Kapri', writes()), ['Duval Timothy', 'Sam Dew', 'Bill K. Kapri']);
  assert.deepEqual(read('Duval Timothy, Sounwave & Bekon', writes()), ['Duval Timothy', 'Sounwave', 'Bekon']);
  assert.deepEqual(read('Duval Timothy & Sounwave', writes()), ['Duval Timothy', 'Sounwave']);
  assert.deepEqual(read('Kendrick Lamar, Sounwave', writes()), ['Kendrick Lamar', 'Sounwave']);
  assert.deepEqual(read('Sounwave, Bekon, FNZ', writes()), ['Sounwave', 'Bekon', 'FNZ']);
});

test('GC5: one person or one act still stays whole', () => {
  for(const name of ['van Beethoven, Ludwig', 'Tyler, The Creator', 'Angus & Julia Stone', 'Blood, Sweat & Tears', 'Emerson, Lake & Palmer', 'Hall & Oates',
    'Sammy Davis, Jr.', 'Gladys Knight & The Pips', 'Bob Seger & Silver Bullet Band'])
    assert.deepEqual(read(name, writes(name)), [name]);
  assert.deepEqual(read('Vaughan Williams, Ralph', writes('Ralph Vaughan Williams')), ['Ralph Vaughan Williams'], 'one person, the way they\'re written elsewhere');
  assert.deepEqual(read('Tyler, The Creator & Frank Ocean', writes()), ['Tyler, The Creator', 'Frank Ocean']);
});

test('GC5: a name found in a list counts for the rest of the library', () => {
  assert.deepEqual(read('Angus & Julia Stone', writes('Julia Stone, Ama Sefa')), ['Angus', 'Julia Stone']);
});

test('a retag is seen without being told', () => {
  assert.deepEqual(read('Ade & Bisi', writes('Ade & Bisi')), ['Ade & Bisi']);
  S.tracks[0].details.producers = ['Ade'];
  assert.deepEqual(creditReader()('Ade & Bisi'), ['Ade', 'Bisi']);
});

// GC6: `on` is one record's songs, each a list of details
const on = (album, ...songs) => songs.map((d, i) => ({ tags: { artist: 'Someone', albumArtist: 'Someone', album, title: 't' + i }, details: details(d) }));
const by = (...composers) => ({ composers });

test('GC6: a person spelled two ways on a record reads as their full name', () => {
  for(const [short, full] of [['Duval Timothy', 'Duval Kojo Bankole Timothy'], ['Jason Pounds', 'Jason Kevin Pounds'], ['Kendrick Lamar', 'Kendrick Lamar Duckworth'],
    ['D. Natche', 'Dacoury Dahi Natche'], ['Bill Kapri', 'Bill K. Kapri'], ['Bill K. Kapri', 'Bill Kahan Kapri'], ['Juanita Morton', 'Juanita "Niya" Morton']]){
    S.tracks = on('Big', by(short), by(full));
    const r = creditReader();
    assert.deepEqual([r(short), r(full)], [[full], [full]]);
    assert.equal(r.keyOf(short), r.keyOf(full));
    assert.deepEqual(r.people(short), [{ name: full, roles: null, said: short }], 'and still knows how it was credited');
  }
});

test('GC6: once a record shows it, every record reads that way; without one, two names stay two', () => {
  assert.deepEqual(read('Duval Timothy', ...on('Big', by('Duval Timothy', 'Duval Kojo Bankole Timothy')), ...on('Other', by('Duval Timothy'))), ['Duval Kojo Bankole Timothy']);
  assert.deepEqual(read('John Adams', ...on('One', by('John Adams')), ...on('Two', by('John Luther Adams'))), ['John Adams']);
});

test('GC6: names that could be two people stay as credited', () => {
  assert.deepEqual(read('J. Pounds', ...on('Big', by('J. Pounds'), by('Jason Pounds'), by('John Pounds'))), ['J. Pounds']);
  assert.deepEqual(read('John Smith', ...on('Big', by('John Smith'), by('John Paul Smith'), by('John Adam Smith'))), ['John Smith']);
  assert.deepEqual(read('M. Jackson', ...on('Big', by('M. Jackson', 'Michael Jackson'))), ['M. Jackson'], 'side by side on one song');
  assert.deepEqual(read('Harry Connick', ...on('Big', by('Harry Connick'), by('Harry Connick Jr.'))), ['Harry Connick']);
  assert.deepEqual(read('London Symphony', ...on('Big', by('London Symphony'), by('London Symphony Orchestra'))), ['London Symphony']);
  assert.deepEqual(read('Sam Dew', ...on('Big', by('Sam Dew'), by('Samuel Dewar'))), ['Sam Dew']);
  assert.deepEqual(read('Mary Jane', tr('Mary Jane', { composers: ['Mary Jane Blige'] }), tr('Mary Jane Blige', {})), ['Mary Jane'], 'both are artists here');
});

test('GC6: one word is a person\'s full name only on the same song, and only when nobody else starts with it', () => {
  const song = { composers: ['Sampha Sisay'], performers: [{ name: 'Sampha', role: 'vocals' }] };
  assert.deepEqual(read('Sampha', ...on('Big', song)), ['Sampha Sisay']);
  assert.deepEqual(read('Sampha', ...on('Big', by('Sampha'), by('Sampha Sisay'))), ['Sampha']);
  assert.deepEqual(read('Sampha', ...on('Big', song), ...on('Other', by('Sampha Jones'))), ['Sampha']);
});

test('GC6: an artist here keeps their page under any spelling, and one spelling is picked for the same letters', () => {
  S.tracks = [tr('Kendrick Lamar', { composers: ['Kendrick Lamar Duckworth', 'SAM DEW'] }), ...on('Other', by('Sam Dew', 'Tassia Reis', 'Tassia Reis', 'Tássia Reis'))];
  const r = creditReader();
  assert.equal(r.artistFor('Kendrick Lamar Duckworth'), 'Kendrick Lamar');
  assert.equal(r.artistFor('Sam Dew'), null);
  assert.deepEqual([r('SAM DEW'), r('Tassia Reis')], [['Sam Dew'], ['Tássia Reis']]);
});
