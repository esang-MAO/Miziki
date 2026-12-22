// "3 mins ago" (src/util/text.js's timeAgo()), used by the backup status,
// the device list, the queue's history and a friend's now-playing line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { timeAgo } from '../../src/util/text.js';

const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;

test('counts minutes, hours and days, one or many', () => {
  assert.equal(timeAgo(-5), 'just now');
  assert.equal(timeAgo(59e3), 'just now');
  assert.equal(timeAgo(MIN), '1 min ago');
  assert.equal(timeAgo(3 * MIN), '3 mins ago');
  assert.equal(timeAgo(HOUR), '1 hour ago');
  assert.equal(timeAgo(5 * HOUR), '5 hours ago');
  assert.equal(timeAgo(DAY), '1 day ago');
  assert.equal(timeAgo(9 * DAY), '9 days ago');
});

// Settings and Privacy added their own "ago" and read "Backed up · 3 mins
// ago ago", or "just now ago".
test('no caller adds a second "ago"', () => {
  for(const f of ['profile/settings.js', 'profile/privacy.js', 'player/queue.js', 'social/screens/friend-store.js']){
    const src = readFileSync(new URL('../../src/' + f, import.meta.url), 'utf8');
    assert.match(src, /timeAgo\(/, f);
    assert.doesNotMatch(src, /' ago'/, f);
  }
});
