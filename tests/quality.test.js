import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QUALITY_LEVELS, levelEffects, loadQuality, saveQuality } from '../src/quality.js';

function fakeStorage(entries = []) {
  const map = new Map(entries);
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)) };
}

test('each level trades resolution, far-variant distance and crowd density', () => {
  assert.deepEqual(QUALITY_LEVELS, ['low', 'medium', 'high']);
  assert.deepEqual(levelEffects('low'), { pixelRatio: 0.75, lodMul: 0.6, density: 0.5 });
  assert.deepEqual(levelEffects('medium'), { pixelRatio: 1, lodMul: 1, density: 1 });
  assert.deepEqual(levelEffects('high'), { pixelRatio: 1, lodMul: 1.4, density: 1 });
});

test('High follows the screen up to two pixels per CSS pixel; the other levels ignore the device', () => {
  const ratio = (level, device) => levelEffects(level, device).pixelRatio;
  for (const [devicePixelRatio, expected] of [[1, 1], [1.5, 1.5], [2, 2], [3, 2], [0.8, 1]]) {
    assert.equal(ratio('high', { devicePixelRatio, deviceMemory: 8 }), expected, `ratio ${devicePixelRatio}`);
  }
  // Safari and Firefox do not report memory.
  assert.equal(ratio('high', { devicePixelRatio: 2 }), 2);
  assert.equal(ratio('medium', { devicePixelRatio: 3, deviceMemory: 8 }), 1);
  assert.equal(ratio('low', { devicePixelRatio: 3, deviceMemory: 8 }), 0.75);
});

test('High stays at one pixel on a weak device and on a TV', () => {
  for (const device of [{ deviceMemory: 4 }, { deviceMemory: 2 }, { deviceMemory: 8, tv: true }, { tv: true }]) {
    assert.equal(levelEffects('high', { devicePixelRatio: 2, ...device }).pixelRatio, 1, JSON.stringify(device));
  }
});

test('a stored level is loaded; anything else falls back to medium', () => {
  assert.equal(loadQuality(fakeStorage([['quality', 'low']])), 'low');
  for (const stored of ['ultra', null, undefined]) {
    assert.equal(loadQuality({ getItem: () => stored }), 'medium', `stored ${stored}`);
  }
  assert.equal(loadQuality(fakeStorage(), 'high'), 'high');
});

test('a saved level round-trips', () => {
  const storage = fakeStorage();
  for (const level of QUALITY_LEVELS) {
    saveQuality(storage, level);
    assert.equal(storage.getItem('quality'), level);
    assert.equal(loadQuality(storage), level);
  }
});
