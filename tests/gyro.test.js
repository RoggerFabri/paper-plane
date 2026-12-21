import test from 'node:test';
import assert from 'node:assert/strict';
import { tiltFromOrientation, PhoneMotion } from '../src/gyro.js';

const DEG = Math.PI / 180;
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('portrait maps beta to pitch and gamma to roll', () => {
  const t = tiltFromOrientation({ beta: 10, gamma: 20 }, { beta: 0, gamma: 0 }, 0);
  near(t.pitch, 10 * DEG);
  near(t.roll, 20 * DEG);
});

test('landscape 90 swaps the axes and flips the roll sign', () => {
  const t = tiltFromOrientation({ beta: 40, gamma: 0 }, { beta: 30, gamma: 0 }, 90);
  near(t.pitch, 0);
  near(t.roll, -10 * DEG);
  const t2 = tiltFromOrientation({ beta: 0, gamma: 15 }, { beta: 0, gamma: 0 }, 90);
  near(t2.pitch, 15 * DEG);
  near(t2.roll, 0);
});

test('180 inverts both axes, 270 swaps like 90', () => {
  const t = tiltFromOrientation({ beta: 40, gamma: 20 }, { beta: 30, gamma: 10 }, 180);
  near(t.pitch, -10 * DEG);
  near(t.roll, -10 * DEG);
  const t2 = tiltFromOrientation({ beta: 5, gamma: 15 }, { beta: 5, gamma: 5 }, 270);
  near(t2.pitch, 10 * DEG);
  near(t2.roll, 0);
  const t3 = tiltFromOrientation({ beta: 10, gamma: 0 }, { beta: 0, gamma: 0 }, 270);
  near(t3.pitch, 0);
  near(t3.roll, 10 * DEG);
});

test('the angle normalises to the nearest quarter turn', () => {
  const a = tiltFromOrientation({ beta: 0, gamma: 10 }, { beta: 0, gamma: 0 }, 450);
  near(a.pitch, 10 * DEG);
  near(a.roll, 0);
  const b = tiltFromOrientation({ beta: 10, gamma: 0 }, { beta: 0, gamma: 0 }, -90);
  near(b.pitch, 0);
  near(b.roll, 10 * DEG);
  const c = tiltFromOrientation({ beta: 0, gamma: 10 }, { beta: 0, gamma: 0 }, 88);
  near(c.pitch, 10 * DEG);
});

test('the first reading calibrates the hold, later deltas steer', () => {
  const seen = [];
  const m = new PhoneMotion((r) => seen.push(r));
  m.consume({ beta: 30, gamma: 5 }, 0);
  near(seen[0].pitch, 0);
  near(seen[0].roll, 0);
  m.consume({ beta: 40, gamma: 5 }, 0);
  near(seen[1].pitch, 10 * DEG);
  m.recalibrate();
  m.consume({ beta: 90, gamma: 90 }, 0);
  near(seen[2].pitch, 0);
  near(seen[2].roll, 0);
});

test('fresh tracks recency', () => {
  const m = new PhoneMotion(() => {});
  const now = performance.now();
  assert.equal(m.fresh(now), false);
  m.consume({ beta: 0, gamma: 0 }, 0);
  assert.equal(m.fresh(now + 100), true);
  assert.equal(m.fresh(now + 400), false);
});