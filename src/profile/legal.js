/* ================= legal: Privacy Policy and Terms of use =================
   Two screens, reached from the sign-in flow
   (profile/settings.js), the Account screen (profile/settings.js) and the
   Privacy screen (profile/privacy.js) — S.profileView.screen = 'privacyPolicy'
   or 'termsOfUse', then renderProfile() (same navigation shape every other
   profile sub-screen already uses).

   The actual words live in docs/PRIVACY_POLICY.md and docs/TERMS_OF_USE.md,
   which are the reviewable source for any wording change — this file is
   the in-app rendering of the exact same text, kept in sync by hand (there's
   no markdown renderer in this app, and the content is short enough that a
   build step to generate one from the other would be more moving parts than
   the two-file-review discipline this engagement already uses for CLAUDE.md
   itself). Built with the same el()/textContent primitives as every other
   screen in this codebase, not innerHTML — not because this static,
   developer-authored text could carry a tag-injection payload (it can't,
   unlike a file's own embedded tags), but because there's no reason for
   this one screen to be the sole exception to how the rest of the app
   builds its DOM. */
import { el } from '../util/dom.js';
import { socialFeaturesOn } from '../social/social-on.js';

const LAST_UPDATED = 'December 15, 2026';
// SO1 (docs/52_SOCIAL_OFF.md): the privacy policy gained its "social
// features are off" paragraph; the terms didn't change.
const PRIVACY_LAST_UPDATED = 'January 2, 2027';

// SO1: shown at the top of the privacy policy while the social side is off.
export const SOCIAL_OFF_POLICY = 'Social features are switched off for now. While they’re off, nothing about you is shared with other people: your crate, room colour, turntable, what you’re spinning and your listening rhythm stay off the server. Signing in only keeps your email, your handle and your private backup with your account, and your ratings, sleeve notes and pinned records go only into that backup. The parts of this page about sharing apply once social features come back.';

function section(body, heading, paragraphs){
  if(heading) body.appendChild(el('h2', null, heading));
  paragraphs.forEach(p => body.appendChild(el('p', null, p)));
}

function bulletList(body, items){
  const ul = el('ul','legal-list');
  items.forEach(item => ul.appendChild(el('li', null, item)));
  body.appendChild(ul);
}

function lastUpdatedNote(body, date){
  body.appendChild(el('p','note','Last updated: ' + (date || LAST_UPDATED)));
}

// FS14 (docs/25_FROM_SCRATCH.md): "legal text at a 34em measure, Archivo
// 16/1.5" -- a scoping class for 21-legal.css's own rule, since #profileBody
// is shared by every other profile sub-screen too.
function legalBody(body){
  body.innerHTML = '';
  const wrap = el('div','legal-screen');
  body.appendChild(wrap);
  return wrap;
}

export function renderPrivacyPolicyScreen(host){
  const body = legalBody(host);
  lastUpdatedNote(body, PRIVACY_LAST_UPDATED);
  body.appendChild(el('p', null,
    'Miziki is a local-first music player. Your music never leaves your device. '
    + 'This page explains what the app does collect, once you turn on the optional '
    + 'account features (sign-in, backup, social).'));
  if(!socialFeaturesOn()) body.appendChild(el('p', null, SOCIAL_OFF_POLICY));

  section(body, 'What’s collected', []);
  bulletList(body, [
    'Email — only to send you a 6-digit sign-in code. It’s never shown to other users and never used for anything else.',
    'Handle, display name, bio and avatar — the profile you choose to show once signed in.',
    'Your room colour and turntable — the cosmetic room colour and turntable model you’ve picked for your profile, published so a friend sees your crate in the same colour and turntable you see it in.',
    'Social activity you choose to share — your crate, ratings and notes, what you’re currently spinning, and your listening rhythm (a one-line verdict and the percentage of your plays in each part of the day — never your individual plays or the times you played them). Sharing “now spinning” and listening rhythm is off by default — you turn each on yourself in the Privacy screen. Listening rhythm also needs at least 20 counted plays before there’s anything to show. A “Don’t share this session” switch in the player lets you skip sharing “now spinning” for one listening session without changing the setting itself. A shared “now spinning” tag like “at golden hour” says roughly what time of day it is where you are, which implies an approximate time zone; a shared listening rhythm says which part of the day you tend to listen in, which implies something about your daily routine. Neither ever reveals exact times, a location, or individual plays.',
    'Milestones (hitting a rare pressing) show on your own disc, share card and crate — never on a friend’s feed. Anything that is posted to the feed (a record added, pinned, or reviewed) is removed automatically after 45 days.',
    'Your private listening backup — play counts, session counts, achievements and your Collection, sealed/broken-record state, the text of any track edits you’ve made (never the audio itself), playlists, your own ratings, sleeve notes and pinned records, and your app settings. This is private to your account.',
    'Uploaded custom covers and your profile picture — a resized copy (with photo metadata like location stripped out) is stored so it can appear on your other devices. Custom covers are private to your account; your profile picture is public, since it doubles as your account’s avatar once you’re signed in.',
  ]);

  section(body, 'What’s never collected', []);
  bulletList(body, [
    'Your music files. Audio stays on your device — nothing is uploaded, ever, even when signed in.',
    'Embedded cover art inside your music files — it stays with the file.',
    'Your location. Used on your own device for Sundown’s sunset calculation. The one exception is the weather for the Weather room: with location on, Miziki sends your location rounded to about 10 km to Open-Meteo (open-meteo.com, a free weather service), once when a whole record finishes until you find the Weather room, and at most once an hour while that room, or Live sky on the Night sky room, is showing. Nothing else about you goes with it, and nothing is sent with location off. If you choose the Nychthemeron appearance (light by day, dark by night), the only thing kept from this is today’s sunrise and sunset times — never your coordinates — so the app can pick the right look before the page even finishes loading. Your device also uses your location to tell which of 24 cities you’re nearest, for the city room colours. Only the city rooms you find are kept, with your other room colours (and in your account backup if you’re signed in), never your location. A city room’s name does show a city you’ve been near.',
    'Contacts, analytics, advertising identifiers, or tracking of any kind. Miziki makes no requests to any third party at all, other than your own Supabase project, when you’ve signed in, LRCLIB (lrclib.net, a free lyrics library), when you open Lyrics on a song with no lyrics or with untimed ones, and Open-Meteo for the weather, as above. That LRCLIB lookup sends that one song’s artist, title, album and length, and nothing about you; the lyrics that come back stay on your device. When you open an artist’s page while signed in, and that artist isn’t already in Miziki’s shared cache, Miziki’s server looks the artist’s name up on MusicBrainz (musicbrainz.org, a free music encyclopedia) to find related artists’ records. Your phone doesn’t contact MusicBrainz, and only the artist’s name is sent: never who you are or what you listen to. In the same way, when a record’s credits name someone who isn’t an artist in your library and isn’t in that cache yet, the server asks MusicBrainz whether the name is an artist’s legal name, so the credit can open that artist’s page. Only the name is sent. And when you open a song’s credits, the server may ask MusicBrainz which songs it samples or covers, and which sampled or covered it. Only that song’s artist and title are sent. To open an artist’s page with a photo, the server follows MusicBrainz’s link to Wikidata and Wikimedia Commons (wikimedia.org, a free picture library), and for related artists’ records it asks the Cover Art Archive (coverartarchive.org) for their covers. The pictures reach your phone through Miziki’s server, so neither learns who is looking, and Miziki’s server keeps no copy of them.',
  ]);

  section(body, 'Who can see what', []);
  bulletList(body, [
    'Your listening backup and your custom covers are private to your account — nobody else ever reads them in the ordinary course of running the app.',
    'Your handle, display name and avatar are visible to other signed-in users, except anyone you’ve blocked.',
    'Your room colour and turntable are visible to whoever can already see your crate (the same private/friends/public setting), never to anyone your crate itself is closed to.',
    'Anything you choose to share — including listening rhythm — follows your visibility setting (private, friends, or everyone — friends by default), found in the Privacy screen.',
  ]);

  section(body, 'Where your data lives, and for how long', [
    'Your account data is stored in Miziki’s own Supabase project, hosted in the US (East region), which acts as a data processor on Miziki’s behalf — it doesn’t use your data for its own purposes. Your data is kept until you delete it or delete your account.',
    'To get a copy: use Download my data (Privacy screen) at any time, signed in or not. It produces one JSON file with everything described above — no audio, no images.',
    'To delete it: use Delete account (Account screen). This permanently removes your account, handle, backup, custom covers, profile picture, and all social data from the server. It’s irreversible. Your music and listening history on your own device are never touched by this.',
  ]);

  section(body, 'Who can use Miziki', [
    'You must be at least 16 years old to create an account. You must own, or otherwise have the right to play, any music you add to your library.',
  ]);

  section(body, 'Community rules', [
    'If you use the social features, don’t impersonate anyone, harass other users, or post illegal content in your profile, bio, or notes. Reports against other accounts are reviewed, and violations can lead to content being removed, an account being restricted, or an account being deleted.',
  ]);

  section(body, 'Changes to this policy', [
    'If this policy changes, the date at the top will be updated and the new version will be shown the same way — as a screen inside the app.',
  ]);

  section(body, 'Contact', [
    'Questions about this policy, or about your data: sckhitokiri@gmail.com',
  ]);
}

export function renderTermsScreen(host){
  const body = legalBody(host);
  lastUpdatedNote(body);
  body.appendChild(el('p', null,
    'By using Miziki, you agree to these terms. If you don’t agree, don’t use the app. '
    + 'See the Privacy policy for what data is collected and how it’s handled — these terms '
    + 'are about using the app itself.'));

  section(body, 'What Miziki is', [
    'Miziki is a local-first music player: it plays FLAC, WAV, ALAC and MP3 files you choose from your own device. Your music is never uploaded. Signing in adds optional features on top — a private backup of your listening history and settings, and a social layer for sharing your crate with friends — but the player works fully without ever signing in.',
  ]);

  section(body, 'Who can use it', [
    'You must be at least 16 years old to create an account. You must own, or otherwise have the legal right to play, every piece of music you add to your library. Miziki doesn’t provide or sell music — it only plays files you already have.',
  ]);

  section(body, 'Your account', [
    'You’re responsible for your own account and for keeping your sign-in code private (there’s no password — codes are single-use and emailed to you). You can sign out of one device or every device at once from the Account screen, and delete your account entirely at any time; see the Privacy policy for exactly what deletion removes.',
  ]);

  section(body, 'Your content', [
    'You own the music, photos, and text (track edits, notes, bio) you add. By choosing to share something, you’re allowing the friends your visibility setting permits to see it. Miziki doesn’t claim ownership of anything you create or upload, and doesn’t use it for any purpose beyond showing it to you and whoever you’ve chosen to share it with.',
  ]);

  section(body, 'Community rules', ['Using the social features, you agree not to:']);
  bulletList(body, [
    'impersonate another person or account,',
    'harass, threaten, or abuse other users,',
    'post illegal content, or',
    'upload a profile picture, bio, note, or custom cover that violates any of the above.',
  ]);
  body.appendChild(el('p', null,
    'Reports against other accounts are reviewed. A violation of these rules can lead to '
    + 'content being removed, an account being restricted, or an account being deleted, at '
    + 'Miziki’s discretion.'));

  section(body, 'No warranty, and availability', [
    'Miziki is a small, independently run project. It’s provided “as is,” without guarantees of uptime, availability, or that it will always work exactly as described. Back up anything irreplaceable the same way you would with any other software — Download my data, in the Privacy screen, is there for exactly that.',
  ]);

  section(body, 'Changes to these terms', [
    'If these terms change, the date at the top will be updated and the new version will be shown the same way — as a screen inside the app.',
  ]);

  section(body, 'Contact', [
    'Questions about these terms: sckhitokiri@gmail.com',
  ]);
}

// TR2 (docs/19_PLAYER.md): legalLinksRow() moved to the tiny, often-reached
// profile/legal-links.js leaf, which this file's own two screens no longer
// need -- callers that only want the link row no longer pull this file's
// full Privacy Policy/Terms of use text in with it.
