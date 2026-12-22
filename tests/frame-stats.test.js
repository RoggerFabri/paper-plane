import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFrameStats } from '../src/frame-stats.js';

test('p95 is the frame time 95% of frames stay within', () => {
  const stats = createFrameStats();
  // 1..100 ms in a scrambled order.
  for (let i = 0; i < 100; i++) stats.add(((i * 37) % 100) + 1);
  assert.equal(stats.take().p95, 95);
});

test('frames over a 60 fps and a 30 fps budget are counted, on-time ones are not', () => {
  const stats = createFrameStats();
  // Vsync intervals as floating-point timestamp differences produce them.
  for (const ms of [16.66, 16.700000000000728, 16.8, 25, 33.30000000000109, 33.4, 120]) stats.add(ms);
  const { frames, over16, over33 } = stats.take();
  assert.deepEqual({ frames, over16, over33 }, { frames: 7, over16: 5, over33: 2 });
});

test('every report starts over', () => {
  const stats = createFrameStats();
  stats.add(50);
  stats.take();
  assert.deepEqual(stats.take(), { frames: 0, p95: null, over16: 0, over33: 0 });
  stats.add(8);
  assert.deepEqual(stats.take(), { frames: 1, p95: 8, over16: 0, over33: 0 });
});

test('a window longer than the buffer keeps the newest samples and counts every frame', () => {
  const stats = createFrameStats(10);
  for (let i = 0; i < 10; i++) stats.add(100);
  for (let i = 0; i < 10; i++) stats.add(8);
  assert.deepEqual(stats.take(), { frames: 20, p95: 8, over16: 10, over33: 10 });
});
