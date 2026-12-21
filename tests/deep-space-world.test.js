import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SCENES, SCENE_ORDER } from '../src/scenes.js';
import { SPACE_ROUTE } from '../src/deep-space.js';
import { World } from '../src/world.js';

test('Deep Space is the third scene and the only space one', () => {
  assert.deepEqual(SCENE_ORDER, ['islands', 'candy', 'space']);
  assert.ok(SCENES.space.space);
  assert.ok(!SCENES.islands.space && !SCENES.candy.space);
});

// The README's G3 budget, counted like perf-budget.test.js does (instanced meshes weigh their count).
const MAX_TRIANGLES = 80_000;
const MAX_MESHES = 1_000;

function worldCounts(scene) {
  let triangles = 0;
  let meshes = 0;
  scene.traverseVisible((mesh) => {
    if (!mesh.isMesh) return;
    const instances = mesh.isInstancedMesh ? mesh.count : 1;
    if (instances === 0) return;
    const { index, attributes } = mesh.geometry;
    triangles += (index?.count ?? attributes.position.count) / 3 * instances;
    meshes++;
  });
  return { triangles, meshes };
}

test('a Deep Space world is skyless, waterless and timeless: dark background, no fog, fixed light', () => {
  const scene = new THREE.Scene();
  // The scene is shared between worlds: fog carried over from a terrain switch must be cleared.
  scene.fog = new THREE.Fog(0xffffff, 350, 1500);
  const world = new World(scene, SCENES.space, { dayLength: Infinity, phase: 0.75 });
  assert.equal(scene.fog, null);
  assert.equal(world.daylight, 1);
  assert.equal(world.groundHeight(120, -400), -Infinity);
  // No terrain or weather machinery at all.
  assert.equal(world.land, undefined);
  assert.equal(world.ocean, undefined);
  assert.equal(world.clouds, undefined);
  assert.equal(world.meteors, undefined);
  assert.ok(world.space);
  assert.ok(world.space.bodies.length > 0);
  const { triangles, meshes } = worldCounts(scene);
  assert.ok(triangles > 0 && meshes > 0, 'no geometry generated');
  assert.ok(triangles <= MAX_TRIANGLES, `${triangles} triangles > ${MAX_TRIANGLES}`);
  assert.ok(meshes <= MAX_MESHES, `${meshes} meshes > ${MAX_MESHES}`);
  world.dispose();
  assert.equal(scene.children.length, 0);
});

test('the backdrop rides the camera while the bodies keep their world coordinates', () => {
  const scene = new THREE.Scene();
  const world = new World(scene, SCENES.space, { dayLength: Infinity, phase: 0.75 });
  const camera = new THREE.PerspectiveCamera();
  const focus = new THREE.Vector3(900, 120, -800);
  const before = world.space.bodies.map((b) => [b.x, b.y, b.z]);
  camera.position.set(300, 90, -200);
  world.update(1, camera, focus);
  camera.position.set(-150, 40, 50);
  world.update(1, camera, focus);
  assert.deepEqual(world.space.backdrop.position.toArray(), [-150, 40, 50]);
  assert.deepEqual(world.space.bodies.map((b) => [b.x, b.y, b.z]), before);
  assert.equal(world.time.value, 2);
  world.dispose();
});

test('a space world never advances its phase, even when built with the default day length', () => {
  const world = new World(new THREE.Scene(), SCENES.space);
  const start = world.phase;
  const camera = new THREE.PerspectiveCamera();
  const focus = new THREE.Vector3();
  world.update(5, camera, focus);
  world.update(5, camera, focus);
  assert.equal(world.phase, start);
  assert.ok(world.time.value > 0, 'the world clock still runs for the art');
  world.dispose();
});

test('the spawn sits 140 units before the first route waypoint, facing the second', () => {
  const { spawn, rings } = SCENES.space;
  assert.deepEqual(rings.route, SPACE_ROUTE);
  const [r0, r1] = SPACE_ROUTE;
  const legX = r1[0] - r0[0];
  const legZ = r1[2] - r0[2];
  const len = Math.hypot(legX, legZ);
  const back = 140 / len;
  assert.ok(Math.abs(spawn.x - (r0[0] - legX * back)) < 1e-9);
  assert.ok(Math.abs(spawn.z - (r0[2] - legZ * back)) < 1e-9);
  assert.equal(spawn.y, r0[1]);
  // Forward is (-sin heading, -cos heading): it points down the first leg.
  assert.ok(Math.abs(-Math.sin(spawn.heading) - legX / len) < 1e-9);
  assert.ok(Math.abs(-Math.cos(spawn.heading) - legZ / len) < 1e-9);
});

test('a terrain world keeps its sky, water and clouds, with no space object', () => {
  const scene = new THREE.Scene();
  const world = new World(scene, SCENES.islands, { dayLength: 600, phase: 0.4 });
  assert.equal(world.space, undefined);
  assert.ok(scene.fog);
  assert.ok(world.ocean && world.clouds);
  world.dispose();
});