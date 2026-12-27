import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickStart, startOverride } from '../src/start-pick.js';

test('a launch never repeats the start of the one before', () => {
  for (let last = 0; last < 5; last++) {
    for (let r = 0; r < 1; r += 0.01) assert.notEqual(pickStart(5, r, String(last)), last);
  }
});

test('every other start is equally likely, whatever the last one was', () => {
  for (let last = 0; last < 5; last++) {
    const hits = [0, 0, 0, 0, 0];
    for (let i = 0; i < 400; i++) hits[pickStart(5, (i + 0.5) / 400, String(last))]++;
    assert.deepEqual(hits, hits.map((_, i) => (i === last ? 0 : 100)));
  }
});

test('a missing or junk last index leaves the whole list open', () => {
  for (const last of [null, undefined, '', ' ', 'junk', '-1', '5', '1.5', 'NaN', '1e9', '{}']) {
    const seen = new Set();
    for (let i = 0; i < 50; i++) seen.add(pickStart(5, i / 50, last));
    assert.deepEqual([...seen].sort(), [0, 1, 2, 3, 4], `last index ${JSON.stringify(last)}`);
  }
});

test('a single start is picked every time', () => {
  for (const last of [null, '0', 'junk']) assert.equal(pickStart(1, 0.99, last), 0);
});

test('the start override takes the first valid index and ignores anything else', () => {
  assert.equal(startOverride(5, undefined, '3'), 3);
  assert.equal(startOverride(5, 2, '3'), 2);
  assert.equal(startOverride(5, 0, null), 0);
  assert.equal(startOverride(5, 'junk', '4'), 4);
  for (const junk of [undefined, null, '', ' ', 'junk', '-1', '5', '1.5', 5, -1, NaN, true, [], {}]) {
    assert.equal(startOverride(5, junk), undefined, `override ${JSON.stringify(junk)}`);
  }
});
