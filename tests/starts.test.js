import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createFlightState, stepFlight } from '../src/flight.js';
import { SCENES } from '../src/scenes.js';
import { idleControls } from '../src/title-idle.js';
import { World } from '../src/world.js';

const STEP = 1 / 10;
const IDLE_SECONDS = 8;
// The title's weave runs on the page clock, so a slow launch joins it part way through.
const CLOCKS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
// Islands start at a radius of 28; in Candy only castles, mills, bears, spires, peaks and giant lollipops are this big.
const LANDMARK_SCALE = 28;

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// A world as the first frame of a launch at `start` builds it: tiles placed, and all of Candy's landmass filled.
function launchAt(def, { x, y, z }) {
  const world = new World(new THREE.Scene(), def);
  world.update(0, new THREE.PerspectiveCamera(), new THREE.Vector3(x, y, z));
  assert.ok(!world.landmass?.job, 'the landmass is still being filled');
  return world;
}

// Big things within `reach` ahead of the plane, inside the middle of the view and not hidden behind higher ground.
function landmarksAhead(world, { x, y, z, heading }, reach = 500) {
  return world.land.items.filter(({ position: p, scale }) => {
    const dx = p.x - x, dz = p.z - z;
    if (scale.x < LANDMARK_SCALE || Math.hypot(dx, dz) > reach) return false;
    if (Math.abs(wrap(Math.atan2(-dx, -dz) - heading)) > 0.6) return false;
    const top = Math.max(world.groundHeight(p.x, p.z), p.y + scale.y * 0.4);
    for (let k = 0.1; k < 0.7; k += 0.1) {
      if (world.groundHeight(x + dx * k, z + dz * k) > y + (top - y) * k) return false;
    }
    return true;
  });
}

for (const id of ['islands', 'candy']) {
  const def = SCENES[id];

  test(`${id} has five separate starts near the origin`, () => {
    assert.equal(def.starts.length, 5);
    def.starts.forEach((a, i) => {
      assert.deepEqual(Object.keys(a).sort(), ['heading', 'x', 'y', 'z']);
      assert.ok(Object.values(a).every(Number.isFinite));
      assert.ok(Math.hypot(a.x, a.z) < 3000, `start ${i} is too far out for float precision`);
      for (const b of def.starts.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 400, `start ${i} has a near twin`);
    });
  });

  test(`${id} starts are clear of the land, with something to fly towards`, () => {
    def.starts.forEach((start, i) => {
      const world = launchAt(def, start);
      const ground = Math.max(0, world.groundHeight(start.x, start.z));
      assert.ok(start.y - ground > 20, `start ${i} is only ${(start.y - ground).toFixed(1)} above the ground`);
      assert.ok(landmarksAhead(world, start).length > 0, `start ${i} looks at nothing`);
      for (const { variant, position, scale } of world.land.items) {
        if (!world.spireVariants?.has(variant)) continue;
        const gap = Math.hypot(position.x - start.x, position.z - start.z) - scale.x * def.spire.radiusAt(1);
        assert.ok(gap > 5, `start ${i} is inside a spire`);
      }
      world.dispose();
    });
  });

  test(`${id} starts let the title flight weave on without climbing over anything`, () => {
    def.starts.forEach((start, i) => {
      for (const clock of CLOCKS) {
        const world = launchAt(def, start);
        const s = Object.assign(createFlightState(), start);
        const terrain = {};
        for (let t = 0; t < IDLE_SECONDS; t += STEP) {
          const at = `start ${i}, title clock ${clock} s, ${t.toFixed(1)} s in`;
          world.terrainAhead(s, terrain);
          assert.ok(s.y >= terrain.clear, `${at}: at ${s.y.toFixed(1)}, avoidance wants ${terrain.clear.toFixed(1)}`);
          stepFlight(s, idleControls(clock + t), STEP, terrain);
          const { x, z } = s;
          world.pushOutOfSpires(s);
          assert.ok(s.x === x && s.z === z, `${at}: pushed out of a spire`);
          world.land.update(s.x, s.z);
          world.land.tick(STEP);
        }
        world.dispose();
      }
    });
  });
}

test('Deep Space keeps its one spawn', () => {
  assert.equal(SCENES.space.starts, undefined);
  assert.ok(SCENES.space.spawn);
});
