import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { TiledProps, GROW, isFar, CLOUD_LOD_DISTANCE, LOD_BAND, World } from '../src/world.js';
import { SCENES } from '../src/scenes.js';
import { levelEffects } from '../src/quality.js';

const SIZE = 100;
const FULL = 8;

// Every tile holds a landmark limited to one tile away (ring 1) and a plain prop, with radius 2.
function makeProps() {
  return new TiledProps(new THREE.Group(), {
    tileSize: SIZE, radius: 2, salt: 1, material: new THREE.MeshBasicMaterial(),
    variants: [new THREE.BoxGeometry(), new THREE.BoxGeometry()],
    place: (rand, x0, z0) => [
      { variant: 0, position: new THREE.Vector3(x0 + 20, 0, z0 + 20), rotation: new THREE.Quaternion(), scale: new THREE.Vector3(FULL, FULL, FULL), ring: 1 },
      { variant: 1, position: new THREE.Vector3(x0 + 60, 0, z0 + 60), rotation: new THREE.Quaternion(), scale: new THREE.Vector3(FULL, FULL, FULL) },
    ],
  });
}

// X scale of the instance placed at (x, z), or undefined when none is drawn there.
function drawnScale(props, variant, x, z) {
  const mesh = props.meshes[variant];
  const m = new THREE.Matrix4();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    if (m.elements[12] === x && m.elements[14] === z) return Math.hypot(m.elements[0], m.elements[1], m.elements[2]);
  }
  return undefined;
}

const listed = (props, variant, x, z) => props.items.find((it) => it.variant === variant && it.position.x === x && it.position.z === z);
const versions = (props) => props.meshes.map((m) => m.instanceMatrix.version);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-4, `${actual} != ${expected}`);

// Standing in tile 0, then crossing into tile 1, unlocks the landmarks of column 2.
function unlocked() {
  const props = makeProps();
  props.update(0, 0);
  props.update(SIZE, 0);
  return props;
}

test('the first placement stands at full size', () => {
  const props = makeProps();
  props.update(0, 0);
  near(drawnScale(props, 0, 20, 20), FULL);
  near(listed(props, 0, 20, 20).scale.x, FULL);
});

test('a ring-limited prop unlocked by distance rises from nothing to full size', () => {
  const props = unlocked();
  near(drawnScale(props, 0, 220, 20), 0);
  assert.equal(listed(props, 0, 220, 20).scale.x, 0);
  near(drawnScale(props, 0, 120, 20), FULL);

  let last = 0;
  for (let i = 0; i < 3; i++) {
    props.tick(GROW / 4);
    const s = drawnScale(props, 0, 220, 20);
    assert.ok(s > last && s < FULL, `scale ${s} after step ${i} from ${last}`);
    near(listed(props, 0, 220, 20).scale.x, s);
    last = s;
  }
  props.tick(GROW / 4);
  near(drawnScale(props, 0, 220, 20), FULL);
  assert.deepEqual(listed(props, 0, 220, 20).scale.toArray(), [FULL, FULL, FULL]);
});

test('props without a ring appear at full size', () => {
  const props = unlocked();
  near(drawnScale(props, 1, 360, 60), FULL);
});

test('a prop that leaves its ring vanishes at once', () => {
  const props = makeProps();
  props.update(0, 0);
  assert.ok(listed(props, 0, -80, 20));
  props.update(SIZE, 0);
  assert.equal(listed(props, 0, -80, 20), undefined);
  assert.equal(drawnScale(props, 0, -80, 20), undefined);
});

test('growing does not change what is drawn or how many', () => {
  const props = unlocked();
  const fresh = makeProps();
  fresh.update(SIZE, 0);
  assert.deepEqual(props.meshes.map((m) => m.count), fresh.meshes.map((m) => m.count));
  props.tick(GROW);
  assert.deepEqual(props.items, fresh.items);
  for (const [i, mesh] of props.meshes.entries()) {
    assert.equal(mesh.count, fresh.meshes[i].count);
    const used = mesh.count * 16;
    assert.deepEqual(mesh.instanceMatrix.array.slice(0, used), fresh.meshes[i].instanceMatrix.array.slice(0, used));
  }
});

test('ticking writes nothing when nothing is growing', () => {
  const props = makeProps();
  props.update(0, 0);
  const idle = versions(props);
  props.tick(0.016);
  assert.deepEqual(versions(props), idle);

  props.update(SIZE, 0);
  props.tick(GROW);
  const done = versions(props);
  props.tick(0.016);
  assert.deepEqual(versions(props), done);
});

test('a grow carries on across a tile crossing', () => {
  const props = unlocked();
  props.tick(GROW / 2);
  const half = drawnScale(props, 0, 220, 20);
  props.update(SIZE, SIZE);
  near(drawnScale(props, 0, 220, 20), half);
  near(listed(props, 0, 220, 20).scale.x, half);
  props.tick(GROW / 2);
  near(drawnScale(props, 0, 220, 20), FULL);
});

test('detail switches only once a distance is past the threshold by the band', () => {
  assert.equal(isFar(901, undefined, 900), true);
  assert.equal(isFar(899, undefined, 900), false);
  // Near stays near up to threshold + band, far stays far down to threshold - band.
  assert.equal(isFar(900 + LOD_BAND, false, 900), false);
  assert.equal(isFar(900 + LOD_BAND + 1, false, 900), true);
  assert.equal(isFar(900 - LOD_BAND + 1, true, 900), true);
  assert.equal(isFar(900 - LOD_BAND, true, 900), false);
});

// One instance in the middle of every tile, far variants beyond `distance`.
function makeSpread(distance = 250) {
  return new TiledProps(new THREE.Group(), {
    tileSize: SIZE, radius: 3, salt: 1, material: new THREE.MeshBasicMaterial(),
    variants: [new THREE.BoxGeometry()], far: { variants: [new THREE.BoxGeometry()], distance },
    place: (rand, x0, z0) => [
      { variant: 0, position: new THREE.Vector3(x0 + 50, 0, z0 + 50), rotation: new THREE.Quaternion(), scale: new THREE.Vector3(1, 1, 1) },
    ],
  });
}

// X positions drawn by a mesh in the row of tiles at z = 50.
function drawnRow(mesh) {
  const m = new THREE.Matrix4();
  const xs = [];
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    if (m.elements[14] === 50) xs.push(m.elements[12]);
  }
  return xs.sort((a, b) => a - b);
}

test('distance detail follows the eye, holds inside the band and survives a tile crossing', () => {
  const props = makeSpread();
  const eye = new THREE.Vector3(50, 0, 50);
  props.update(eye.x, eye.z);
  props.relod(eye);
  assert.deepEqual(drawnRow(props.meshes[0]), [-150, -50, 50, 150, 250]);
  assert.deepEqual(drawnRow(props.farMeshes[0]), [-250, 350]);
  assert.equal(props.meshes[0].count + props.farMeshes[0].count, props.items.length);

  // 250 units on, the instance at 350 is 50 away; the one at 50 is 250 away, inside the band.
  eye.x = 300;
  props.update(eye.x, eye.z);
  props.relod(eye);
  assert.deepEqual(drawnRow(props.meshes[0]), [50, 150, 250, 350, 450, 550]);
  assert.deepEqual(drawnRow(props.farMeshes[0]), [650]);
  // One unit past the band it drops to the far mesh, and stays there one unit back inside the band.
  eye.x = 351;
  props.update(eye.x, eye.z);
  props.relod(eye);
  assert.ok(drawnRow(props.farMeshes[0]).includes(50));
  eye.x = 320;
  props.update(eye.x, eye.z);
  props.relod(eye);
  assert.ok(drawnRow(props.farMeshes[0]).includes(50));
});

test('sharing out distance detail writes nothing while no instance changes it', () => {
  const props = makeSpread();
  const eye = new THREE.Vector3(50, 0, 50);
  props.update(eye.x, eye.z);
  props.relod(eye);
  const before = versions(props);
  eye.x += 1;
  props.relod(eye);
  assert.deepEqual(versions(props), before);
});

test('every cloud past the threshold is a plain puff at High, and near ones keep full detail', () => {
  for (const [level, threshold] of [['high', CLOUD_LOD_DISTANCE], ['low', CLOUD_LOD_DISTANCE * 0.6]]) {
    const world = new World(new THREE.Scene(), SCENES.candy, { phase: 0.25 });
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 120, 17);
    world.setQuality(levelEffects(level));
    world.update(0, camera, new THREE.Vector3(0, 120, 0));
    const m = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const distances = (meshes) => meshes.flatMap((mesh) => Array.from({ length: mesh.count }, (_, i) => {
      mesh.getMatrixAt(i, m);
      return position.setFromMatrixPosition(m).distanceTo(camera.position);
    }));
    const near = distances(world.clouds.meshes);
    const far = distances(world.clouds.farMeshes);
    assert.ok(near.length > 0 && far.length > 0, `${level}: ${near.length} near, ${far.length} far`);
    assert.ok(Math.max(...near) <= threshold + 1e-3, `${level}: full-detail cloud ${Math.max(...near)} away`);
    assert.ok(Math.min(...far) > threshold - 1e-3, `${level}: plain puff only ${Math.min(...far)} away`);
    world.dispose();
  }
});

test('a quality change mid-grow places everything at full size with no leftover grow', () => {
  const props = unlocked();
  props.tick(GROW / 4);
  props.setLodMul(0.5);
  props.update(SIZE, 0);
  near(drawnScale(props, 0, 220, 20), FULL);
  const settled = versions(props);
  props.tick(0.016);
  assert.deepEqual(versions(props), settled);
});
