// GC3 (docs/72_GATEFOLD_CREDITS.md): a downloader's advert goes, real notes stay.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAdvert, withoutAdverts } from '../../src/library/comment-adverts.js';

test('adverts for downloaders are seen', () => {
  for(const s of [
    'Music from Deezer, Spotify, Apple Music, YouTube \u2014 all in one easy-to-use bot!',
    'YouTube \u2014 all in one easy-to-use bot!',
    'Downloaded with @SomeMusicBot',
    'https://t.me/some_music_bot',
    'Join our Telegram for free FLAC albums and more songs every day',
    'Download any album in lossless: t.me/somechannel \u2013 download music free',
    'Downloaded from www.some-music-site.example',
  ]) assert.equal(isAdvert(s), true, s);
});

test('real notes that use the same words stay', () => {
  for(const s of [
    'Visit https://someartist.bandcamp.com',
    'Downloaded from https://someartist.bandcamp.com',
    'Download includes a 24-page booklet with lyrics and photographs from the sessions.',
    'Download the booklet at www.somelabel.example for the full session notes.',
    'Bonus track from the Spotify Singles session, recorded at Electric Lady in one afternoon.',
    'The drum machine we called the Bot plays on every song but two.',
    'First released on YouTube and SoundCloud in 2011, remastered here from the original tapes.',
    'Thanks to everyone in the Telegram group who sent in field recordings.',
    'Follow the band on Spotify, Apple Music and YouTube. Written and recorded in a church hall outside Accra.',
    'Recorded live to tape over two nights.',
  ]) assert.equal(isAdvert(s), false, s);
});

test('a long note that mentions a bot and two services is left alone', () => {
  const long = 'We made this record between two houses and a borrowed studio, passing files back and forth. '.repeat(5);
  assert.equal(isAdvert(long + 'A bot moved it from Spotify to YouTube.'), false);
});

test('an advert line under real notes takes only itself away', () => {
  assert.equal(withoutAdverts('Recorded in Accra, 2019.\nMixed by Dee Akin.\nDownloaded with @SomeMusicBot'), 'Recorded in Accra, 2019.\nMixed by Dee Akin.');
  assert.equal(withoutAdverts('Downloaded with @SomeMusicBot'), '');
  assert.equal(withoutAdverts('Recorded in Accra, 2019.'), 'Recorded in Accra, 2019.');
});
