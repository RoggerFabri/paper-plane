// Island shapes are built from jittered solids; a corner nudged two ways opens a crack you can see the sea through.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { islandGeometry, largeIslandGeometry, shoreProfile } from '../src/landscape.js';
import { jitter, rng, surfaceHeight } from '../src/geometry.js';
import { SCENES } from '../src/scenes.js';

const { kit } = SCENES.islands;

// The seeds and options world.js builds its variants from.
const ISLANDS = {
  'wild 11': (k, o) => islandGeometry(11, k, null, o),
  'wild 23': (k, o) => islandGeometry(23, k, null, { ...o, twin: true }),
  'wild 37': (k, o) => islandGeometry(37, k, null, o),
  'farm 52': (k, o) => islandGeometry(52, k, { houses: [1, 2], barn: true }, o),
  'village 67': (k, o) => islandGeometry(67, k, { houses: [3, 4], barn: false }, { ...o, twin: true }),
  'big 101': (k, o) => largeIslandGeometry(101, k, o),
  'big 202': (k, o) => largeIslandGeometry(202, k, o),
  'big 303': (k, o) => largeIslandGeometry(303, k, o),
};

// The same island with black buildings and no trees, reduced to its beach, meadow and hill triangles.
const BLACK = 0x000000;
const bare = { ...kit, walls: [BLACK], roofs: [BLACK], barn: { wall: BLACK, roof: BLACK }, chimney: BLACK };
function groundOf(build) {
  const g = build(bare, { props: false });
  const { position: p, color: c, glow } = g.attributes;
  const out = [];
  for (let i = 0; i < p.count; i += 3) {
    if (glow.getX(i) > 0 || c.getX(i) + c.getY(i) + c.getZ(i) === 0) continue;
    for (let k = i; k < i + 3; k++) out.push(p.getX(k), p.getY(k), p.getZ(k));
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
}

// Edges with an odd number of triangles; a closed solid has none.
function openEdges(geo) {
  const p = (geo.index ? geo.toNonIndexed() : geo).attributes.position;
  const place = (i) => [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1e4) || 0).join();
  const edges = new Map();
  for (let i = 0; i < p.count; i += 3) {
    const v = [place(i), place(i + 1), place(i + 2)];
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const key = [v[a], v[b]].sort().join('|');
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  return [...edges.values()].filter((n) => n % 2).length;
}

for (const [name, build] of Object.entries(ISLANDS)) {
  test(`island ${name}: beach, meadow and hills have no cracks`, () => {
    const ground = groundOf(build);
    assert.ok(ground.attributes.position.count >= 3 * 140, 'most of the ground is missing');
    assert.equal(openEdges(ground), 0);
  });

  test(`island ${name}: the beach slopes into the sea all the way round`, () => {
    const ground = groundOf(build);
    const height = surfaceHeight(ground);
    const { radii } = shoreProfile(ground);
    const unit = name.startsWith('big') ? 200 : 50, tall = name.startsWith('big') ? 86 : 47; // typical world size
    for (let i = 0; i < radii.length; i += 4) {
      const a = (i * 2 * Math.PI) / radii.length, r = radii[i] - 4 / unit;
      const rise = (height(Math.cos(a) * r, Math.sin(a) * r) - 0.015) * tall;
      assert.ok(rise > 0 && rise < 4, `${rise.toFixed(1)} up, 4 in from the waterline, at ${a.toFixed(2)}`);
    }
  });

  test(`island ${name}: every tree stands in the ground`, () => {
    const feet = [];
    const note = (parts, x, y, z) => feet.push([x, y, z]);
    build({ ...kit, smallTree: note, bigTree: note }, { props: true });
    const height = surfaceHeight(groundOf(build));
    assert.ok(feet.length > 2, 'no trees');
    for (const [x, y, z] of feet) {
      const gap = y - height(x, z);
      assert.ok(gap < 1e-4 && gap > -0.05, `a trunk starts ${gap.toFixed(3)} off the ground at ${x.toFixed(2)}, ${z.toFixed(2)}`);
    }
  });
}

test('jitter keeps a cylinder closed where its surface wraps around', () => {
  for (const sides of [5, 6, 11, 28]) {
    assert.equal(openEdges(jitter(new THREE.CylinderGeometry(1, 1.1, 0.3, sides), 0.1, rng(7))), 0, `${sides} sides`);
  }
});
