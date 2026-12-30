// Run with node --test timeline.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('./timeline.js');

test('multiple cuts close gaps and seek the correct source frame', () => {
  const clips = [T.span('A', 10), T.span('B', 5)];
  for (const time of [2, 4, 8]) T.split(clips, time);
  assert.equal(T.split(clips, 4), -1);
  assert.equal(T.remove(clips, 1, 9), 7);
  assert.equal(T.locate(clips, 2).source, 4);
  T.remove(clips, 2, 7);
  assert.equal(T.locate(clips, 6).clip.id, 'B');
  assert.equal(T.duration(clips), 11);
  assert.equal(T.remove(clips, 1, 5, true), 3);
  assert.deepEqual(clips, [{ id: 'A', in: 4, out: 8, speed: 1 }]);
});

test('cuts use source seconds even on a sped-up clip', () => {
  const clips = [{ ...T.span('A', 12), in: 2, speed: 2 }];
  T.split(clips, 1.25);
  assert.equal(clips[0].out, 4.5);
  assert.equal(clips[1].in, 4.5);
  assert.equal(T.duration(clips), 5);
  assert.equal(T.locate(clips, 5).source, 12);
});

test('trimmed audio respects its offset, speed and exclusive end', () => {
  const track = { start: 1, in: 4, out: 8, speed: 0.5 };
  assert.deepEqual([0, 1, 2, 9].map(t => T.musicTime(track, t)), [null, 4, 4.5, null]);
});

test('Shorts preserve aspect ratio and pan in output coordinates', () => {
  assert.deepEqual(T.resolution('9:16', 1440), [1440, 2560]);
  const [x, y, w, h] = T.placement({ ...T.frame('9:16', 1.5), x: 10 }, 1080, 1920, 1920, 1080);
  assert.equal(w / h, 16 / 9);
  assert.equal(x + w / 2, 648);
  assert.equal(y + h / 2, 960);
});
