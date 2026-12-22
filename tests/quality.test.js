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
