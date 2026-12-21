import test from 'node:test';
import assert from 'node:assert/strict';
import { createReveals, updateReveals, ENTER_DELAY } from '../src/landmark-reveal.js';

const cam = (x, y, z, lx, ly, lz) => ({ pos: { x, y, z }, lookDir: { x: lx, y: ly, z: lz } });

test('view: shows only after ENTER_DELAY inside the cone', () => {
  const reveals = createReveals([{ name: 'Jupiter', kind: 'view', dir: [0, 0, 1] }]);
  const c = cam(0, 0, 0, 0, 0, 1);
  updateReveals(reveals, ENTER_DELAY - 0.1, c);
  assert.equal(reveals[0].shown, false);
  updateReveals(reveals, 0.2, c);
  assert.equal(reveals[0].shown, true);
});

test('view: hides at once on exit and needs ENTER_DELAY again', () => {
  const reveals = createReveals([{ name: 'Jupiter', kind: 'view', dir: [0, 0, 1] }]);
  updateReveals(reveals, ENTER_DELAY, cam(0, 0, 0, 0, 0, 1));
  assert.equal(reveals[0].shown, true);
  updateReveals(reveals, 0.1, cam(0, 0, 0, 0, 0, -1));
  assert.equal(reveals[0].shown, false);
  updateReveals(reveals, 0.4, cam(0, 0, 0, 0, 0, 1));
  assert.equal(reveals[0].shown, false);
  updateReveals(reveals, 0.4, cam(0, 0, 0, 0, 0, 1));
  assert.equal(reveals[0].shown, true);
});

test('view: cone angle decides in vs out', () => {
  const dir = (az) => [Math.sin((az * Math.PI) / 180), 0, Math.cos((az * Math.PI) / 180)];
  const near = createReveals([{ name: 'A', kind: 'view', dir: dir(30), cone: 34 }]);
  const far = createReveals([{ name: 'B', kind: 'view', dir: dir(40), cone: 34 }]);
  const c = cam(0, 0, 0, 0, 0, 1);
  updateReveals(near, 1, c);
  updateReveals(far, 1, c);
  assert.equal(near[0].shown, true);
  assert.equal(far[0].shown, false);
});

test('near: shows within dist and hides beyond', () => {
  const reveals = createReveals([{ name: 'Moon', kind: 'near', pos: [0, 0, 100], dist: 320 }]);
  updateReveals(reveals, 1, cam(0, 0, 0, 0, 0, 1));
  assert.equal(reveals[0].shown, true);
  updateReveals(reveals, 1, cam(0, 0, 500, 0, 0, 1));
  assert.equal(reveals[0].shown, false);
});

test('view: falls back to the direction from camera to pos', () => {
  const reveals = createReveals([{ name: 'Satellite', kind: 'view', pos: [0, 0, 100] }]);
  updateReveals(reveals, 1, cam(0, 0, 0, 0, 0, 1));
  assert.equal(reveals[0].shown, true);
  updateReveals(reveals, 1, cam(0, 0, 50, 0, 0, -1));
  assert.equal(reveals[0].shown, false);
});

test('enter delay scales with dt', () => {
  const reveals = createReveals([{ name: 'Sun', kind: 'view', dir: [0, 0, 1] }]);
  const c = cam(0, 0, 0, 0, 0, 1);
  updateReveals(reveals, 0.4, c);
  assert.equal(reveals[0].shown, false);
  updateReveals(reveals, 0.4, c);
  assert.equal(reveals[0].shown, true);
});