// Island shapes are built from jittered solids; a corner nudged two ways opens a crack you can see the sea through.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { islandGeometry, largeIslandGeometry } from '../src/landscape.js';
import { jitter, rng } from '../src/geometry.js';
import { SCENES } from '../src/scenes.js';

const { kit } = SCENES.islands;
const place = (p, i) => [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1e4) || 0).join();

// Edges with a triangle on one side only, among the triangles of `colors` (all when omitted). A closed solid has none.
function openEdges(geo, colors) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position;
  const wanted = colors?.map((c) => new THREE.Color(c));
  const edges = new Map();
  let triangles = 0;
  for (let i = 0; i < p.count; i += 3) {
    if (wanted) {
      const c = g.attributes.color;
      const near = (w) => Math.abs(c.getX(i) - w.r) + Math.abs(c.getY(i) - w.g) + Math.abs(c.getZ(i) - w.b) < 1e-5;
      if (!wanted.some(near)) continue;
    }
    triangles++;
    const v = [0, 1, 2].map((k) => place(p, i + k));
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const key = [v[a], v[b]].sort().join('|');
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  return { triangles, open: [...edges.values()].filter((n) => n % 2).length };
}

// The seeds and settlements world.js builds its variants from.
const ISLANDS = {
  'wild 11': () => islandGeometry(11, kit), 'wild 23': () => islandGeometry(23, kit), 'wild 37': () => islandGeometry(37, kit),
  'farm 52': () => islandGeometry(52, kit, { houses: [1, 2], barn: true }),
  'village 67': () => islandGeometry(67, kit, { houses: [3, 4], barn: false }),
  'big 101': () => largeIslandGeometry(101, kit), 'big 202': () => largeIslandGeometry(202, kit), 'big 303': () => largeIslandGeometry(303, kit),
};

for (const [name, build] of Object.entries(ISLANDS)) {
  test(`island ${name}: beach, lowland and hills have no cracks`, () => {
    const { triangles, open } = openEdges(build(), [kit.shore, kit.lowland, kit.hillColor()]);
    assert.ok(triangles > 100, `only ${triangles} ground triangles found`);
    assert.equal(open, 0);
  });
}

test('jitter keeps a cylinder closed where its surface wraps around', () => {
  for (const sides of [5, 6, 11, 28]) {
    assert.equal(openEdges(jitter(new THREE.CylinderGeometry(1, 1.1, 0.3, sides), 0.1, rng(7))).open, 0, `${sides} sides`);
  }
});
