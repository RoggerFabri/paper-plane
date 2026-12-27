// Every shader the flight needs is compiled behind the menu. The compiling itself needs WebGL; what these tests pin
// down is that each material shown later has a stand-in to compile, and that the stand-in outlives it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Rings } from '../src/rings.js';
import { World } from '../src/world.js';
import { createFlightState } from '../src/flight.js';
import { SCENES, SCENE_ORDER } from '../src/scenes.js';

// What three.js tells programs apart by, as far as these materials differ.
const programKey = ({ type, material: m, geometry: { attributes } }) => [
  type, m.type, m.transparent, m.blending, m.side, m.vertexColors, m.flatShading, m.fog, m.sizeAttenuation,
  !!attributes.normal, attributes.color?.itemSize, m.customProgramCacheKey(),
].join();

const shown = (scene) => {
  const objects = [];
  scene.traverse((o) => { if (o.material) objects.push(o); });
  return objects;
};
const countDisposals = (objects) => {
  const counts = new Map();
  for (const o of objects) {
    for (const r of [o.material, o.geometry]) {
      if (counts.has(r)) continue;
      counts.set(r, 0);
      r.addEventListener('dispose', () => counts.set(r, counts.get(r) + 1));
    }
  }
  return counts;
};

for (const id of SCENE_ORDER) {
  test(`${id}: rings, bursts and sprinkles only use programs a prototype holds`, () => {
    const scene = new THREE.Scene();
    const rings = new Rings(scene, SCENES[id].rings);
    const held = new Set(rings.prototypes.children.map(programKey));
    rings.reset(createFlightState());
    assert.equal(rings.update(rings.current.position.clone(), 1 / 60, 0), 1);
    const objects = shown(scene);
    assert.equal(objects.some((o) => o.isPoints), SCENES[id].rings.confetti);
    assert.equal(rings.bursts.length, 1);
    for (const o of objects) assert.ok(held.has(programKey(o)), `no prototype for ${programKey(o)}`);
  });

  test(`${id}: the ring prototypes outlive bursts and clear(), and are never in the scene`, () => {
    const scene = new THREE.Scene();
    const rings = new Rings(scene, SCENES[id].rings);
    const before = [...rings.prototypes.children];
    const disposals = countDisposals(before);
    rings.reset(createFlightState());
    rings.update(rings.current.position.clone(), 1 / 60, 0);
    for (let i = 0; i < 100; i++) rings.update(new THREE.Vector3(0, 1e6, 0), 1 / 60, 0);
    assert.equal(rings.bursts.length + rings.sprinkles.length, 0, 'the burst never ended');
    rings.clear();
    assert.equal(scene.children.length, 0);
    assert.deepEqual(rings.prototypes.children, before);
    assert.ok([...disposals.values()].every((n) => n === 0), 'a prototype was disposed during play');
  });
}

test('setStyle disposes the old ring prototypes once and builds the new ones', () => {
  const rings = new Rings(new THREE.Scene(), SCENES.candy.rings);
  const old = countDisposals(rings.prototypes.children);
  assert.equal(rings.prototypes.children.length, 4);
  rings.setStyle(SCENES.islands.rings);
  assert.deepEqual([...old.values()], [...old.values()].map(() => 1));
  assert.equal(rings.prototypes.children.length, 3, 'Islands has no confetti to prepare');
  for (const o of rings.prototypes.children) assert.ok(!old.has(o.material) && !old.has(o.geometry));
});

for (const id of SCENE_ORDER.filter((key) => !SCENES[key].space)) {
  test(`${id}: one near cloud waits hidden from the start and is the first one used`, () => {
    const scene = new THREE.Scene();
    const world = new World(scene, SCENES[id], { phase: 0.5 });
    try {
      assert.equal(world.cloudPool.length, 1);
      const [cloud] = world.cloudPool;
      assert.equal(cloud.visible, false);
      assert.equal(cloud.parent, world.root);
      assert.equal(cloud.material.transparent, true);
      assert.equal(cloud.material.depthWrite, false);
      assert.ok(cloud.material.emissive.equals(world.cloudMaterial.emissive));
      assert.equal(cloud.material.emissiveIntensity, world.cloudMaterial.emissiveIntensity);

      world.clouds.update(0, 0);
      const camera = new THREE.PerspectiveCamera();
      camera.position.copy(world.clouds.items[0].position).add(new THREE.Vector3(0, 0, 100));
      world.updateNearClouds(camera);
      assert.equal(world.cloudPool[0], cloud);
      assert.equal(cloud.visible, true);
      for (const mesh of world.cloudPool) assert.equal(programKey(mesh), programKey(cloud));
    } finally {
      world.dispose();
    }
  });
}
