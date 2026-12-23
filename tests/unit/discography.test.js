// MZF-1 PR 8 (docs/70_MIZIKI_FORMAT.md): MusicBrainz's discography, for
// standard editions and singles in release order.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { S } from '../../src/state.js';
import { singleReleaseDate, isMbEditionOf, rememberDiscography, discographyFor } from '../../src/library/discography.js';
import { albumSingles } from '../../src/library/singles.js';
import { findNewEditions } from '../../src/library/editions.js';
import { rawAlbumKey } from '../../src/library/album-key.js';
import { discographyFrom } from '../../supabase/functions/_shared/mb-connections.js';

const mk = (album, title, addedAt, artist = 'Ade Okonkwo') => ({ id: album + '/' + title, duration: 240, addedAt, tags: { title, artist, albumArtist: artist, album } });
const DISC = [
  { title: 'Ocean Floor', title_norm: 'ocean floor', type: 'single', date: '2025-03-01' },
  { title: 'Lagos Rain', title_norm: 'lagos rain', type: 'single', date: '2024-11-15' },
  { title: 'Golden Hour', title_norm: 'golden hour', type: 'album', date: '2025-06-20' },
  { title: 'Paper Moons', title_norm: 'paper moons', type: 'ep', date: '2023' },
];

beforeEach(() => { S.albumSplits = {}; S.albumEditions = {}; });

test('the server keeps an artist\'s own albums, singles and EPs, oldest first, without live or compilation records', () => {
  const browse = { 'release-groups': [
    { title: 'Golden Hour', 'primary-type': 'Album', 'first-release-date': '2025-06-20' },
    { title: 'Ocean Floor', 'primary-type': 'Single', 'first-release-date': '2025-03-01' },
    { title: 'Live at Nkembo', 'primary-type': 'Album', 'secondary-types': ['Live'], 'first-release-date': '2026-01-01' },
    { title: 'Best Of', 'primary-type': 'Album', 'secondary-types': ['Compilation'] },
    { title: 'Film', 'primary-type': 'Other' },
    { title: 'Paper Moons', 'primary-type': 'EP', 'first-release-date': 'soon' },
  ] };
  assert.deepEqual(discographyFrom(browse), [
    { title: 'Ocean Floor', title_norm: 'ocean floor', type: 'single', date: '2025-03-01' },
    { title: 'Golden Hour', title_norm: 'golden hour', type: 'album', date: '2025-06-20' },
    { title: 'Paper Moons', title_norm: 'paper moons', type: 'ep', date: '' },
  ]);
});

test('a single\'s release date comes from its own release group', () => {
  assert.equal(singleReleaseDate(DISC, 'ocean floor'), '2025-03-01');
  assert.equal(singleReleaseDate(DISC, 'satellites'), '');
});

test('with release dates known, the singles pocket is in release order', () => {
  S.tracks = [mk('Golden Hour', 'Ocean Floor', 50), mk('Golden Hour', 'Lagos Rain', 50), mk('Golden Hour', 'Satellites', 50),
    mk('Ocean Floor - Single', 'Ocean Floor', 10), mk('Satellites', 'Satellites', 5), mk('Lagos Rain - Single', 'Lagos Rain', 20)];
  assert.deepEqual(albumSingles('golden hour', [0, 1, 2]).map(s => s.song), ['Satellites', 'Ocean Floor', 'Lagos Rain'], 'without: the order you added them');
  rememberDiscography('Ade Okonkwo', DISC);
  assert.ok(discographyFor('ade okonkwo'));
  assert.deepEqual(albumSingles('golden hour', [0, 1, 2]).map(s => [s.song, s.order]), [['Lagos Rain', 1], ['Ocean Floor', 2], ['Satellites', 3]],
    'with: release order, and a single MusicBrainz doesn\'t date goes after');
});

test('a new edition with no edition words is found exactly, from the artist\'s albums', () => {
  assert.equal(isMbEditionOf("Golden Hour (Ade's Version)", 'Golden Hour', DISC), true);
  assert.equal(isMbEditionOf('Golden Hour - Live Lounge Sessions', 'Golden Hour', DISC), true);
  assert.equal(isMbEditionOf('Golden Hour', 'Golden Hour', DISC), false);
  assert.equal(isMbEditionOf('Paper Moons (Reprise)', 'Paper Moons', DISC), false, 'an EP is not an album');
  assert.equal(isMbEditionOf('Golden Hour (Ade\'s Version)', 'Golden Hour', [...DISC, { title: "Golden Hour (Ade's Version)", title_norm: "golden hour ade s version", type: 'album', date: '' }]), false,
    'not when MusicBrainz lists it as an album of its own');
  rememberDiscography('Ade Okonkwo', DISC);
  const mine = [mk('Golden Hour', 'Ocean Floor', 1)];
  const fresh = [mk("Golden Hour (Ade's Version)", 'Ocean Floor', 2), mk("Golden Hour (Ade's Version)", 'New Song', 2)];
  const [plan] = findNewEditions([...mine, ...fresh], fresh, new Set([rawAlbumKey(mine[0])]));
  assert.equal(plan.baseKey, rawAlbumKey(mine[0]));
  assert.deepEqual(plan.added.map(t => t.tags.title), ['New Song']);
});

test('the edge function answers { discography } from migration 036, sending MusicBrainz the artist name only', async () => {
  const { readFileSync } = await import('node:fs');
  const fn = readFileSync(new URL('../../supabase/functions/mb-connections/index.ts', import.meta.url), 'utf8');
  const part = fn.slice(fn.indexOf('if (typeof body.discography === "string")'), fn.indexOf('const name = String(body.name'));
  assert.match(part, /db\.from\("mb_discography"\)\.upsert/);
  assert.match(part, /\/release-group\?artist=\$\{mbid\}&type=album\|single\|ep&limit=100/);
  assert.equal((part.match(/await mb\(/g) || []).length, 2, 'a search and a browse, two calls at most');
  const sql = readFileSync(new URL('../../supabase/migrations/036_discography.sql', import.meta.url), 'utf8');
  assert.match(sql, /create table public\.mb_discography/);
  assert.match(sql, /grant execute on function public\.artist_discography\(text\) to anon, authenticated;/);
  assert.match(sql, /insert into private\.schema_migrations \(version\) values \(36\);/);
  assert.ok(readFileSync(new URL('../../supabase/migrations/undo/036_discography.undo.sql', import.meta.url), 'utf8').includes('drop table if exists public.mb_discography'));
});
