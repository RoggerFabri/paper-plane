import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { TiledProps, GROW } from '../src/world.js';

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
