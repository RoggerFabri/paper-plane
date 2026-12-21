import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SCENES } from '../src/scenes.js';
import { World } from '../src/world.js';

// The reference G3 budget in the README. Counting submitted world geometry
// without camera culling is conservative; mesh count is a draw-call proxy,
// not measured GPU timing or a guarantee of 60 fps.
const MAX_TRIANGLES = 80_000;
const MAX_MESHES = 1_000;

function worldCounts(scene) {
  let triangles = 0;
  let meshes = 0;
  scene.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const instances = mesh.isInstancedMesh ? mesh.count : 1;
    if (instances === 0) return;
    const { index, attributes } = mesh.geometry;
    triangles += (index?.count ?? attributes.position.count) / 3 * instances;
    meshes++;
  });
  return { triangles, meshes };
}

test('budget counts indexed and unindexed geometry, active instances and visible meshes', () => {
  const scene = new THREE.Scene();
  const geo = new THREE.PlaneGeometry(1, 1); // two indexed triangles
  const material = new THREE.MeshBasicMaterial();
  const instanced = new THREE.InstancedMesh(geo, material, 10);
  instanced.count = 3;
  const empty = new THREE.InstancedMesh(geo, material, 10);
  empty.count = 0;
  const unindexed = geo.toNonIndexed();
  const hidden = new THREE.Group();
  hidden.visible = false;
  hidden.add(new THREE.Mesh(geo, material));
  scene.add(instanced, empty, new THREE.Mesh(unindexed, material), hidden);
  try {
    assert.deepEqual(worldCounts(scene), { triangles: 8, meshes: 2 });
  } finally {
    geo.dispose();
    unindexed.dispose();
    material.dispose();
    instanced.dispose();
    empty.dispose();
  }
});

// Terrain scenes only: Deep Space has no day-night look to sample, and its budget is pinned in
// deep-space-world.test.js (no clock involved there).
for (const [id, def] of Object.entries(SCENES).filter(([, sceneDef]) => sceneDef.looks)) {
  test(`${id}: generated world stays within the reference triangle and mesh budgets`, () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 2600);
    const world = new World(scene, def, { phase: 0.25 });
    const focus = new THREE.Vector3();
    try {
      // Sample seeded tiles around the origin, across positive/negative tile
      // transitions and farther away. Day and night differ in visible meshes.
      for (const phase of [0.25, 0.75]) {
        world.phase = phase;
        world.applyTimeOfDay();
        for (const [x, z] of [[0, 0], [420, 0], [-420, -420], [1500, 1800], [-1800, 1600]]) {
          focus.set(x, 120, z);
          camera.position.set(x, 120, z + 12);
          world.update(0, camera, focus);
          const { triangles, meshes } = worldCounts(scene);
          const at = `${id} phase ${phase} at (${x}, ${z})`;
          assert.ok(triangles > 0 && meshes > 0, `${at}: no geometry generated`);
          assert.ok(triangles <= MAX_TRIANGLES, `${at}: ${triangles} triangles > ${MAX_TRIANGLES}`);
          assert.ok(meshes <= MAX_MESHES, `${at}: ${meshes} meshes > ${MAX_MESHES}`);
        }
      }
    } finally {
      world.dispose();
    }
  });
}
