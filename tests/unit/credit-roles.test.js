// GC4 (docs/72_GATEFOLD_CREDITS.md): what a credit says someone did.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { labelled, rolesNamed, roleGroup, roleRank, roleInSentence } from '../../src/library/credit-roles.js';

test('a run-together job in front of a name is read as the role it means', () => {
  const cases = {
    'aandrcoordinator/X': 'A&R coordinator', 'additionalengineer/X': 'Additional engineer', 'additionalproducer/X': 'Additional producer',
    'backgroundvocalist/X': 'Background vocalist', 'choirarranger/X': 'Choir arranger', 'coproducer/X': 'Co-producer', 'author/X': 'Lyricist',
    'mixingengineer/X': 'Mixer', 'masteringengineer/X': 'Mastering engineer', 'recordingengineer/X': 'Recording engineer', 'executiveproducer/X': 'Executive producer',
    'MainArtist/X': 'Performer', 'associatedperformer/X': 'Performer', 'assistantrecordingengineer/X': 'Assistant recording engineer', 'conductor/X': 'Conductor',
    'drumprogrammer/X': 'Drum programmer', 'bassguitar/X': 'Bass guitar', 'doublebass/X': 'Double bass', 'theremin/X': 'Theremin',
  };
  for(const [text, role] of Object.entries(cases)) assert.deepEqual(labelled(text), { roles: [role], name: 'X' }, text);
  assert.deepEqual(labelled('ComposerLyricist/Ama Sefa'), { roles: ['Composer', 'Lyricist'], name: 'Ama Sefa' });
});

test('a name with a slash of its own is not a label', () => {
  for(const s of ['AC/DC', 'Ama Sefa', 'Ama/Kofi', 'him/herself', 'w/ Ama', 'GZA/Genius', '']) assert.equal(labelled(s), null, s);
});

test('a job after a name: ours when it isn\'t something played, the file\'s own words when it is', () => {
  assert.deepEqual(rolesNamed('producer'), ['Producer']);
  assert.deepEqual(rolesNamed('Mixing Engineer'), ['Mixer']);
  assert.deepEqual(rolesNamed('Executive Producer'), ['Executive producer']);
  assert.deepEqual(rolesNamed('keys'), ['keys']);
  assert.deepEqual(rolesNamed('Hammond B3'), ['Hammond B3']);
  assert.deepEqual(rolesNamed('guitar, producer'), ['guitar', 'Producer']);
  assert.deepEqual(rolesNamed(''), []);
});

test('each role lands in its group', () => {
  const groups = {
    made: ['Producer', 'Co-producer', 'Vocal producer', 'Executive producer', 'Choir arranger', 'Songwriter', 'Conductor', 'Music director', 'Orchestrator'],
    played: ['Performer', 'Featured', 'Background vocalist', 'bass', 'Concertmaster', 'Drum programmer', 'recorder', 'Theremin'],
    board: ['Mixer', 'Remixer', 'Mastering engineer', 'mastering', 'Vocal engineer', 'A&R coordinator', 'Production coordinator', 'Studio personnel', 'Editor'],
  };
  for(const [g, roles] of Object.entries(groups)) roles.forEach(r => assert.equal(roleGroup(r), g, r));
  assert.ok(roleRank('Producer') < roleRank('Co-producer') && roleRank('Co-producer') < roleRank('Background vocalist'));
});

test('a role inside a sentence keeps the capitals that matter', () => {
  assert.equal(roleInSentence('Co-producer'), 'co-producer');
  for(const r of ['A&R coordinator', 'MC', 'Hammond B3', 'Fender Rhodes', 'keys']) assert.equal(roleInSentence(r), r);
});
