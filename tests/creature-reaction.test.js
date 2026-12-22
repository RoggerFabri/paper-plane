import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  ATTACK, SETTLE, GULL_RADIUS, FLOCK_RADIUS, createDisturbance, disturb, scatterOffset, swirlOffset,
} from '../src/creature-reaction.js';
import { Birds } from '../src/birds.js';
import { Gulls } from '../src/gulls.js';

const DT = 1 / 60;
const run = (d, seconds, distance, radius = GULL_RADIUS) => {
  let active = false;
  for (let t = 0; t < seconds; t += DT) active = disturb(d, DT, distance, radius);
  return active;
};

test('a plane outside the radius never disturbs', () => {
  const d = createDisturbance();
  assert.equal(run(d, 2, GULL_RADIUS + 1), false);
  assert.deepEqual(d, createDisturbance());
});

test('a close plane disturbs fully within ATTACK, a grazing one only slightly', () => {
  const close = createDisturbance();
  assert.equal(run(close, ATTACK + DT, 5), true);
  assert.equal(close.level, 1);
  const graze = createDisturbance();
  run(graze, 2, GULL_RADIUS - 5);
  assert.ok(graze.level > 0 && graze.level < 0.25, `${graze.level}`);
});

test('after the plane leaves, the disturbance settles steadily to nothing over SETTLE', () => {
  const d = createDisturbance();
  run(d, 1, 5);
  let last = d.level;
  for (let t = 0; t < SETTLE * 0.9; t += DT) {
    assert.equal(disturb(d, DT, 1000, GULL_RADIUS), true);
    assert.ok(d.level < last);
    last = d.level;
  }
  assert.equal(run(d, SETTLE * 0.1 + 2 * DT, 1000), false);
  assert.deepEqual(d, createDisturbance());
});

test('a settled reaction has no offset at all', () => {
  for (const offset of [scatterOffset, swirlOffset]) {
    const o = offset({}, 0, 3, 12.5, 1, 0);
    for (const v of [o.x, o.y, o.z]) assert.equal(Math.abs(v), 0);
  }
});

test('scattering gulls flee away from the plane, upwards, along different paths', () => {
  const ends = new Set();
  for (let seed = 0; seed < 20; seed++) {
    const o = scatterOffset({}, 1, 1, seed * 3.7, 0.6, -0.8);
    assert.ok(o.x * 0.6 - o.z * 0.8 > 8, `seed ${seed} did not flee`);
    assert.ok(o.y > 4);
    // Heading (0 = towards -Z) points where the gull is going.
    assert.ok(-Math.sin(o.heading) * o.x - Math.cos(o.heading) * o.z > 0);
    ends.add(`${Math.round(o.x)}:${Math.round(o.z)}`);
  }
  assert.ok(ends.size > 15);
});

test('swirling creatures lift and circle while pushed away from the plane', () => {
  const quadrants = new Set();
  let sum = 0;
  for (let t = 0; t < 2; t += 0.1) {
    const o = swirlOffset({}, 1, t, 4.2, 1, 0);
    quadrants.add(`${o.x > 8}:${o.z > 0}`);
    assert.ok(o.y > 0 && Math.hypot(o.x, o.z) < 30);
    sum += o.x;
  }
  assert.equal(quadrants.size, 4);
  assert.ok(sum > 0);
});

const positions = (mesh) => {
  const m = new THREE.Matrix4();
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, m);
    return new THREE.Vector3().setFromMatrixPosition(m);
  });
};
const FAR = { x: 1e5, y: 100, z: 1e5 };

test('gulls near the plane scatter, keep scattering across a tile rebuild, then rejoin their orbit', () => {
  const village = () => ({ variant: 4, position: { x: 300, z: 0 }, scale: { x: 45, y: 38 } });
  const land = { items: [village()], radius: 3 };
  const scene = new THREE.Scene();
  const gulls = new Gulls(scene, { items: [] }, land);
  const idle = new Gulls(scene, { items: [] }, land);
  const spread = () => Math.max(...positions(gulls.mesh).map((p, i) => p.distanceTo(positions(idle.mesh)[i])));
  const step = (focus, seconds) => {
    for (let t = 0; t < seconds; t += DT) {
      gulls.update(DT, focus);
      idle.update(DT, FAR);
    }
  };
  step(FAR, 0.1);
  assert.equal(spread(), 0);
  step(positions(idle.mesh)[0].clone(), 0.6);
  const scattered = spread();
  assert.ok(scattered > 15, `${scattered}`);
  land.items = [village()]; // the tile grid scrolled: same island, new objects
  step(FAR, DT);
  assert.ok(spread() > scattered * 0.8);
  step(FAR, SETTLE + 0.1);
  assert.ok(spread() < 1e-6);
  gulls.dispose();
  idle.dispose();
});

test('only drawn flocks react, and a settled flock goes back to costing nothing', () => {
  const birds = new Birds(new THREE.Scene(), 'butterflies');
  const focus = new THREE.Vector3();
  birds.update(DT, focus);
  birds.setDensity(0.25); // draws part of the first flock only
  const at = (f) => new THREE.Vector3(f.x, f.y, f.z);
  const [drawn, culled] = birds.flocks;
  for (let i = 0; i < 30; i++) birds.update(DT, at(culled).setX(culled.x + 1));
  assert.equal(culled.calm.level, 0);
  for (let i = 0; i < 30; i++) birds.update(DT, at(drawn));
  assert.ok(drawn.calm.level > 0.9);
  for (let t = 0; t < SETTLE + 0.1; t += DT) birds.update(DT, focus.set(drawn.x, 2000, drawn.z));
  assert.equal(drawn.calm.level, 0);
  assert.ok(FLOCK_RADIUS < GULL_RADIUS);
  birds.dispose();
});
