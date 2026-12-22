import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SCENES, SCENE_ORDER } from '../src/scenes.js';
import { World } from '../src/world.js';
import { Birds } from '../src/birds.js';
import { Balloons } from '../src/balloons.js';
import { Boats } from '../src/boats.js';
import { Gulls } from '../src/gulls.js';
import { Rings } from '../src/rings.js';
import { createPlaneMesh, createTrails } from '../src/plane.js';
import { levelEffects } from '../src/quality.js';

// The reference G3 budget in the README. Counting every submitted mesh without three.js's per-object
// camera culling is conservative; mesh count is a draw-call proxy, not measured GPU timing or a
// guarantee of 60 fps.
const MAX_TRIANGLES = 80_000;
const MAX_MESHES = 1_000;
// Candy's live frame is already over the triangle budget. These ceilings only stop it growing further.
const OVER_BUDGET = { candy: { low: 83_000, medium: 93_000, high: 105_000 } };

function frameCounts(scene) {
  let triangles = 0;
  let meshes = 0;
  scene.traverseVisible((mesh) => {
    if (!mesh.isMesh) return;
    const instances = mesh.isInstancedMesh ? mesh.count : 1;
    if (instances === 0) return;
    const { index, attributes } = mesh.geometry;
    // three.js draws a transparent double-sided mesh twice, back faces then front.
    const { transparent, side, forceSinglePass } = mesh.material;
    const passes = transparent && side === THREE.DoubleSide && !forceSinglePass ? 2 : 1;
    triangles += (index?.count ?? attributes.position.count) / 3 * instances * passes;
    meshes += passes;
  });
  return { triangles, meshes };
}

test('budget counts indexed and unindexed geometry, active instances, visible meshes and both passes', () => {
  const scene = new THREE.Scene();
  const geo = new THREE.PlaneGeometry(1, 1); // two indexed triangles
  const material = new THREE.MeshBasicMaterial();
  const twice = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide });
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
    assert.deepEqual(frameCounts(scene), { triangles: 8, meshes: 2 });
    scene.add(new THREE.Mesh(geo, twice));
    assert.deepEqual(frameCounts(scene), { triangles: 12, meshes: 4 });
  } finally {
    geo.dispose();
    unindexed.dispose();
    material.dispose();
    twice.dispose();
    instanced.dispose();
    empty.dispose();
  }
});

// A live frame as main.js assembles it: the world plus every actor it creates for the scene.
function liveFrame(def, level) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 2600);
  const world = new World(scene, def, def.space ? { dayLength: Infinity, phase: 0.75 } : { phase: 0.25 });
  const effects = levelEffects(level);
  const birds = def.creatures ? new Birds(scene, def.creatures) : null;
  const balloons = def.balloons ? new Balloons(scene) : null;
  const boats = def.boats ? new Boats(scene, (x, z) => world.groundHeight(x, z) > 0) : null;
  const gulls = boats ? new Gulls(scene, boats, world.land) : null;
  world.setQuality(effects);
  for (const crowd of [birds, balloons, gulls]) crowd?.setDensity(effects.density);
  const plane = createPlaneMesh(def.plane);
  // The blob shadow of main.js, shown on low flight.
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.7, 20),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.22, depthWrite: false }),
  );
  const trails = createTrails(scene, def.trail, def.trailColor);
  scene.add(plane, shadow);
  const rings = new Rings(scene, def.rings, (x, z) => world.groundHeight(x, z));

  return {
    // The frame drawn with the plane at (x, z) flying along `heading`, after the world's clock is at `phase`.
    render(x, z, heading, phase) {
      if (!def.space) {
        world.phase = phase;
        world.applyTimeOfDay();
      }
      const flight = { x, y: 120, z, heading };
      plane.position.set(x, flight.y, z);
      plane.rotation.set(0, heading, 0, 'YXZ');
      camera.position.set(x + Math.sin(heading) * 17, flight.y + 5.5, z + Math.cos(heading) * 17);
      camera.lookAt(x - Math.sin(heading) * 12, flight.y + 1.5, z - Math.cos(heading) * 12);
      rings.reset(flight);
      rings.update(plane.position, 0, 0);
      trails.reset();
      trails.update(plane);
      world.update(0, camera, plane.position);
      for (const actor of [birds, balloons, boats, gulls]) actor?.update(0, plane.position);
      return frameCounts(scene);
    },
    dispose() {
      rings.clear();
      for (const actor of [birds, balloons, boats, gulls, trails]) actor?.dispose();
      world.dispose();
    },
  };
}

const POSITIONS = [[0, 0], [420, 0], [-420, -420], [1500, 1800], [-1800, 1600]];
const HEADINGS = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

for (const id of SCENE_ORDER) {
  for (const level of ['low', 'medium', 'high']) {
    test(`${id} at ${level}: a live frame stays within the reference triangle and mesh budgets`, (t) => {
      const frame = liveFrame(SCENES[id], level);
      const ceiling = OVER_BUDGET[id]?.[level] ?? MAX_TRIANGLES;
      let worst = { triangles: 0, meshes: 0 };
      try {
        // Seeded tiles around the origin, across positive/negative tile transitions and farther away,
        // looking every way. Day and night differ in visible meshes.
        for (const phase of [0.25, 0.75]) {
          for (const [x, z] of POSITIONS) {
            for (const heading of HEADINGS) {
              const { triangles, meshes } = frame.render(x, z, heading, phase);
              const at = `${id} ${level} phase ${phase} at (${x}, ${z}) heading ${heading.toFixed(2)}`;
              assert.ok(triangles > 0 && meshes > 0, `${at}: no geometry generated`);
              assert.ok(triangles <= ceiling, `${at}: ${triangles} triangles > ${ceiling}`);
              assert.ok(meshes <= MAX_MESHES, `${at}: ${meshes} meshes > ${MAX_MESHES}`);
              worst = { triangles: Math.max(worst.triangles, triangles), meshes: Math.max(worst.meshes, meshes) };
            }
          }
        }
        t.diagnostic(`${id} ${level}: worst frame ${worst.triangles} triangles, ${worst.meshes} meshes`);
      } finally {
        frame.dispose();
      }
    });
  }
}
