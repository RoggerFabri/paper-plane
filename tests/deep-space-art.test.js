import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SPACE_ROUTE, EARTH, createDeepSpace } from '../src/deep-space.js';
import { FLIGHT } from '../src/flight.js';

// The route is a closed loop: the last point connects back to the first.
function legs(route = SPACE_ROUTE) {
  const out = [];
  for (let i = 0; i < route.length; i++) {
    const a = route[i], b = route[(i + 1) % route.length];
    out.push({ ax: a[0], ay: a[1], az: a[2], bx: b[0], by: b[1], bz: b[2] });
  }
  return out;
}

function segDist(l, x, y, z) {
  const dx = l.bx - l.ax, dy = l.by - l.ay, dz = l.bz - l.az;
  const lx = x - l.ax, ly = y - l.ay, lz = z - l.az;
  const len2 = dx * dx + dy * dy + dz * dz;
  let t = len2 ? (lx * dx + ly * dy + lz * dz) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(lx - dx * t, ly - dy * t, lz - dz * t);
}

function build() {
  const root = new THREE.Group();
  const space = createDeepSpace(root);
  return { root, space };
}

test('route is a wide closed loop inside the flight envelope', () => {
  assert.ok(SPACE_ROUTE.length >= 10, 'route should have at least 10 waypoints');
  assert.deepEqual(SPACE_ROUTE[0], [5, 64, -115], 'route starts near the spawn');
  for (const [x, y, z] of SPACE_ROUTE) {
    for (const v of [x, y, z]) assert.ok(Number.isFinite(v), 'route point must be finite');
    assert.ok(y >= FLIGHT.floor && y <= FLIGHT.ceiling, `route y ${y} outside flight envelope`);
  }
  // Wide: the loop spans hundreds of units in every axis.
  const xs = SPACE_ROUTE.map((p) => p[0]), zs = SPACE_ROUTE.map((p) => p[2]);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 400);
  assert.ok(Math.max(...zs) - Math.min(...zs) > 800);
});

test('bodies anchor the moon and Earth and keep those plus belt rocks collidable', () => {
  const { root, space } = build();
  const moon = space.bodies.find((b) => b.radius > 50 && b.radius < 120);
  assert.ok(moon, 'one big body (the moon) must exist');
  assert.ok(Math.abs(moon.x + 185) < 1 && Math.abs(moon.y - 115) < 1 && Math.abs(moon.z + 640) < 1);
  assert.ok(moon.radius >= 88 && moon.radius <= 95, `moon radius ${moon.radius} ~ 90`);
  // Earth is the Moon's local companion: collidable like the rest, staged beside it.
  const earth = space.bodies.find((b) => b.radius >= 120);
  assert.ok(earth, 'the Earth companion must exist');
  assert.ok(Math.abs(earth.x - EARTH.x) < 1 && Math.abs(earth.y - EARTH.y) < 1 && Math.abs(earth.z - EARTH.z) < 1);
  assert.ok(earth.radius >= EARTH.radius - 2 && earth.radius <= EARTH.radius + 2, `earth radius ${earth.radius} ~ 150`);
  const rocks = space.bodies.filter((b) => b !== moon && b !== earth);
  assert.ok(rocks.length >= 25 && rocks.length <= 90, `belt should be sparse: ${rocks.length} rocks`);
  for (const r of rocks) assert.ok(r.radius >= 2 && r.radius <= 12, `rock radius ${r.radius}`);
  // Every collision radius covers the true mesh extent, and stays tight to it.
  for (const b of space.bodies) {
    assert.ok(b.radius >= b.extent, `radius ${b.radius} below mesh extent ${b.extent}`);
    assert.ok(b.radius - b.extent <= 0.5, `radius ${b.radius} far above extent ${b.extent}`);
  }
  // The instanced belt draws exactly as many rocks as it lists.
  const belt = [];
  root.traverse((o) => { if (o.isInstancedMesh) belt.push(o); });
  assert.equal(belt.length, 1);
  assert.equal(belt[0].count, rocks.length);
});

test('belt rocks never interpenetrate, with hull padding to spare', () => {
  const { space } = build();
  const moon = space.bodies.find((b) => b.radius > 50);
  const rocks = space.bodies.filter((b) => b !== moon);
  for (let i = 0; i < rocks.length; i++) {
    for (let j = i + 1; j < rocks.length; j++) {
      const a = rocks[i], b = rocks[j];
      const gap = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) - a.radius - b.radius;
      assert.ok(gap >= 12, `rocks overlap by ${(-gap).toFixed(1)}: ${gap.toFixed(1)} < 12 padding`);
    }
    const gap = Math.hypot(rocks[i].x - moon.x, rocks[i].y - moon.y, rocks[i].z - moon.z) - rocks[i].radius - moon.radius;
    assert.ok(gap > 0, `rock at (${rocks[i].x}, ${rocks[i].y}, ${rocks[i].z}) interpenetrates the moon`);
  }
});

test('route legs and ring spots clear every body surface', () => {
  const { space } = build();
  for (const l of legs()) {
    for (const b of space.bodies) {
      const gap = segDist(l, b.x, b.y, b.z) - b.radius;
      assert.ok(gap >= 15, `leg passes ${gap.toFixed(1)} from body at (${b.x}, ${b.y}, ${b.z})`);
    }
  }
  // A flight ring has radius 7, so its spots need 7 + 15 = 22 off every surface.
  for (const [x, y, z] of SPACE_ROUTE) {
    for (const b of space.bodies) {
      const gap = Math.hypot(x - b.x, y - b.y, z - b.z) - b.radius;
      assert.ok(gap >= 22, `ring spot passes ${gap.toFixed(1)} from body at (${b.x}, ${b.y}, ${b.z})`);
    }
  }
});

test('Earth reads beside the Moon without covering it, in the intro framing', () => {
  const { root, space } = build();
  const found = [];
  root.traverse((o) => { if (o.name === 'earth') found.push(o); });
  assert.equal(found.length, 1, 'exactly one Earth landmark');
  const earth = found[0];
  earth.geometry.computeBoundingSphere();
  const cam = new THREE.Vector3(0, 69, 20); // the intro camera, heading ~-0.2
  const moon = space.bodies[0];
  const mv = new THREE.Vector3(moon.x - cam.x, moon.y - cam.y, moon.z - cam.z);
  const ev = earth.getWorldPosition(new THREE.Vector3()).sub(cam);
  const sep = (mv.angleTo(ev) * 180) / Math.PI;
  const moonR = (Math.asin(moon.radius / mv.length()) * 180) / Math.PI;
  const earthR = (Math.asin(earth.geometry.boundingSphere.radius / ev.length()) * 180) / Math.PI;
  // Discs must not fully cover each other: separation beats both radii plus air.
  assert.ok(sep > moonR + earthR + 2, `Earth/Moon separation ${sep.toFixed(1)}° too small (radii ${moonR.toFixed(1)}°+${earthR.toFixed(1)}°)`);
  // Both stay readable from the spawn: inside the 16:9 half-FOVs of a 60° camera (~48°
  // horizontal); 46 keeps the pair beside the Moon, which the local companion must be.
  const toAz = (v) => Math.abs((Math.atan2(v.x, -v.z) * 180) / Math.PI - 11.5); // heading -0.2 looks 11.5° right
  assert.ok(toAz(mv) < 46 && toAz(ev) < 46, 'Earth and Moon both in the intro frame');
});

test('deep space stays inside the G3 budget and the camera far plane', () => {
  const { root, space } = build();
  let triangles = 0, meshes = 0;
  root.traverseVisible((o) => {
    if (o.isMesh) {
      meshes++;
      const instances = o.isInstancedMesh ? o.count : 1;
      triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3 * instances;
    }
  });
  assert.ok(triangles > 0 && triangles <= 6_000, `${triangles} triangles`);
  assert.ok(meshes <= 20, `${meshes} meshes`);
  // Backdrop art lives inside the 2600-unit camera far, measured from the pinned centre.
  space.backdrop.updateMatrixWorld(true);
  let reach = 0;
  space.backdrop.traverse((o) => {
    if (!o.geometry) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    const s = o.geometry.boundingSphere.clone().applyMatrix4(o.matrixWorld);
    reach = Math.max(reach, s.center.length() + s.radius);
  });
  assert.ok(reach <= 2_560, `backdrop reaches ${reach}`);
});

test('layout is seeded and update only tumbles without moving anything', () => {
  const a = build(), b = build();
  assert.deepEqual(a.space.bodies, b.space.bodies, 'two builds must place identical bodies');
  const belt = [];
  a.root.traverse((o) => { if (o.isInstancedMesh) belt.push(o); });
  const before = belt[0].instanceMatrix.array.slice();
  a.space.update(0);
  a.space.update(123.4);
  const after = belt[0].instanceMatrix.array;
  for (let i = 0; i < after.length; i++) {
    assert.ok(Number.isFinite(after[i]), 'instance matrix must stay finite');
    // Translation lives in elements 12..14 and never changes; only rotation does.
    if (i % 16 >= 12 && i % 16 <= 14) assert.equal(after[i], before[i], 'rocks must not translate');
  }
  assert.notDeepEqual(Array.from(after.slice(0, 12)), Array.from(before.slice(0, 12)), 'rocks should tumble');
});