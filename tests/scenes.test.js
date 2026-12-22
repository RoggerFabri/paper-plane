import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SCENES } from '../src/scenes.js';
import { heightField, sampleField } from '../src/terrain.js';
import { islandGeometry, largeIslandGeometry, shoreProfile } from '../src/landscape.js';
import { Coast } from '../src/coast.js';
import { Gulls } from '../src/gulls.js';
import { World } from '../src/world.js';

test('a rotated beach keeps its surf and shallows when the player crosses a tile', () => {
  const scale = new THREE.Vector3(180, 85, 150);
  const position = new THREE.Vector3(0, -1, 0);
  const island = { variant: 7, position, scale, angle: Math.PI / 2 };
  const land = { items: [island], centre: [-1, 0], tileSize: 420, radius: 3 };
  const profile = shoreProfile(largeIslandGeometry(101, SCENES.islands.kit));
  const profiles = [];
  profiles[7] = profile;
  const coast = new Coast(land, profiles);
  const edge = -scale.x * profile.radii[0];
  const sample = z => {
    const { data, width } = coast.texture.image;
    const pixel = d => Math.floor(d * width / coast.extent);
    return data[pixel(z - coast.origin.y) * width + pixel(-coast.origin.x)];
  };
  coast.update();
  const transect = [3, 18, 80].map(offset => sample(edge - offset));
  assert.ok(transect[0] < transect[1] && transect[1] < transect[2], `missing beach gradient: ${transect}`);
  land.centre = [0, 0];
  coast.update();
  assert.deepEqual([3, 18, 80].map(offset => sample(edge - offset)), transect);
  coast.dispose();
});

test('gulls follow a fishing boat and repopulate villages after the old tiles leave', () => {
  const scene = new THREE.Scene();
  const boat = { x: 0, z: 0, phase: 1, isSailboat: false };
  const village = x => ({ variant: 4, position: { x, z: 0 }, scale: { x: 45, y: 38 } });
  const land = { items: [village(300)], radius: 3 };
  const gulls = new Gulls(scene, { items: [boat] }, land);
  const near = (x, radius) => {
    const p = new THREE.Vector3(), m = new THREE.Matrix4();
    for (let i = 0; i < gulls.mesh.count; i++) {
      gulls.mesh.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      if (p.y > 0 && Math.hypot(p.x - x, p.z) < radius) return true;
    }
    return false;
  };
  for (let i = 0; i < 12; i++) {
    boat.x = i * 420;
    land.items = [village(boat.x + 300)];
    gulls.update(0.05, { x: boat.x, y: 1000, z: 0 }); // plane far overhead: nobody reacts
    assert.ok(near(boat.x, 30) && near(boat.x + 300, 60));
  }
  gulls.dispose();
  assert.equal(scene.children.length, 0);
});

test('surf follows the actual beaches, including inlets, rather than a circular island bound', () => {
  const { kit } = SCENES.islands;
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  for (const geo of [islandGeometry(11, kit), largeIslandGeometry(202, kit)]) {
    const mesh = new THREE.Mesh(geo);
    const { radii: profile } = shoreProfile(geo);
    // Compare the horizontal waterline to a vertical probe either side of the beach.
    for (let i = 0; i < profile.length; i += 5) {
      const angle = i * 2 * Math.PI / profile.length;
      const aboveWater = (r) => {
        ray.ray.origin.set(r * Math.cos(angle), 2, r * Math.sin(angle));
        return ray.intersectObject(mesh).some(hit => hit.point.y > 0.015);
      };
      assert.ok(aboveWater(profile[i] - 0.02), `surf detached at ${angle}`);
      assert.ok(!aboveWater(profile[i] + 0.02), `surf inland at ${angle}`);
    }
  }
});

test('Islands has no sideways obstacles, even over the tallest hills', () => {
  const world = new World(new THREE.Scene(), SCENES.islands);
  world.land.update(0, 0);
  for (const { position } of world.land.items) {
    const p = { x: position.x + 1, y: 30, z: position.z };
    const before = { ...p };
    world.pushOutOfSpires(p);
    assert.deepEqual(p, before);
    assert.ok(world.groundHeight(position.x, position.z) > 0);
  }
  world.dispose();
});

test('Candy Kingdom: the avoidance radius covers the whole candy cane hook', () => {
  const { spire } = SCENES.candy;
  const slack = 5 / spire.minScale;
  for (const variant of [0, 1]) {
    const p = spire.build(variant === 0 ? 5 : 9, variant).attributes.position;
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getX(i), p.getZ(i));
      const limit = spire.radiusAt(p.getY(i)) + slack;
      assert.ok(r <= limit, `vertex at height ${p.getY(i).toFixed(3)} is ${r.toFixed(3)} out, limit ${limit.toFixed(3)}`);
    }
  }
});

test('a thin upright disc between height-map samples still counts as land', () => {
  // A disc 0.02 thick standing on edge, its plane between two sample rows (cell size 3/64 ≈ 0.047).
  const disc = new THREE.CylinderGeometry(0.3, 0.3, 0.02, 12);
  disc.rotateX(Math.PI / 2);
  disc.translate(0.01, 0.5, 0.0234);
  const field = heightField(disc);
  assert.ok(sampleField(field, 0.01, 0.0234) > 0.7);
});
