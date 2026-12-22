import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { TiledProps, GROW, isFar, propBounds, CLOUD_LOD_DISTANCE, LOD_BAND, World } from '../src/world.js';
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
  props.draw();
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
  props.draw();
  fresh.draw();
  assert.deepEqual(props.meshes.map((m) => m.count), fresh.meshes.map((m) => m.count));
  props.tick(GROW);
  assert.deepEqual(props.items, fresh.items);
  props.draw();
  fresh.draw();
  for (const [i, mesh] of props.meshes.entries()) {
    assert.equal(mesh.count, fresh.meshes[i].count);
    const used = mesh.count * 16;
    assert.deepEqual(mesh.instanceMatrix.array.slice(0, used), fresh.meshes[i].instanceMatrix.array.slice(0, used));
  }
});

// A frame as the world runs it: advance, draw.
function step(props, dt) {
  props.tick(dt);
  props.draw();
}

test('nothing is uploaded while nothing is growing', () => {
  const props = makeProps();
  props.update(0, 0);
  props.draw();
  const idle = versions(props);
  step(props, 0.016);
  assert.deepEqual(versions(props), idle);

  props.update(SIZE, 0);
  step(props, GROW);
  const done = versions(props);
  step(props, 0.016);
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
  props.draw(null, eye);
  assert.deepEqual(drawnRow(props.meshes[0]), [-150, -50, 50, 150, 250]);
  assert.deepEqual(drawnRow(props.farMeshes[0]), [-250, 350]);
  assert.equal(props.meshes[0].count + props.farMeshes[0].count, props.items.length);

  // 250 units on, the instance at 350 is 50 away; the one at 50 is 250 away, inside the band.
  eye.x = 300;
  props.update(eye.x, eye.z);
  props.draw(null, eye);
  assert.deepEqual(drawnRow(props.meshes[0]), [50, 150, 250, 350, 450, 550]);
  assert.deepEqual(drawnRow(props.farMeshes[0]), [650]);
  // One unit past the band it drops to the far mesh, and stays there one unit back inside the band.
  eye.x = 351;
  props.update(eye.x, eye.z);
  props.draw(null, eye);
  assert.ok(drawnRow(props.farMeshes[0]).includes(50));
  eye.x = 320;
  props.update(eye.x, eye.z);
  props.draw(null, eye);
  assert.ok(drawnRow(props.farMeshes[0]).includes(50));
});

test('sharing out distance detail writes nothing while no instance changes it', () => {
  const props = makeSpread();
  const eye = new THREE.Vector3(50, 0, 50);
  props.update(eye.x, eye.z);
  props.draw(null, eye);
  const before = versions(props);
  eye.x += 1;
  props.draw(null, eye);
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
  props.draw();
  const settled = versions(props);
  step(props, 0.016);
  assert.deepEqual(versions(props), settled);
});

// Takes the float ranges a draw queued for upload, as three.js does when it uploads them.
function takeUploads(props) {
  return props.meshes.map(({ instanceMatrix }) => {
    const ranges = instanceMatrix.updateRanges.map(({ start, count }) => [start, count]);
    instanceMatrix.clearUpdateRanges();
    return ranges;
  });
}

test('a placement uploads the drawn prefix of each buffer, a grow tick only the growing instances', () => {
  const props = makeProps();
  props.update(0, 0);
  props.draw();
  for (const [i, ranges] of takeUploads(props).entries()) {
    assert.deepEqual(ranges, [[0, props.meshes[i].count * 16]]);
    assert.ok(props.meshes[i].count * 16 < props.meshes[i].instanceMatrix.array.length, 'capacity is all used');
  }
  props.draw();
  assert.deepEqual(takeUploads(props), [[], []]);

  props.update(SIZE, 0);
  props.draw();
  for (const [i, ranges] of takeUploads(props).entries()) {
    for (const [start, count] of ranges) assert.ok(start + count <= props.meshes[i].count * 16);
  }
  // Three landmarks of the new column are rising; only their mesh uploads, and nothing past them.
  const slots = props.growing.map((g) => {
    for (let i = 0; i < props.meshes[0].count; i++) {
      const at = props.meshes[0].instanceMatrix.array;
      if (at[i * 16 + 12] === g.placed.position.x && at[i * 16 + 14] === g.placed.position.z) return i;
    }
    throw new Error('growing instance not drawn');
  });
  assert.equal(slots.length, 3);
  step(props, GROW / 4);
  const [grown, plain] = takeUploads(props);
  assert.deepEqual(plain, []);
  assert.deepEqual(grown, [[Math.min(...slots) * 16, (Math.max(...slots) - Math.min(...slots) + 1) * 16]]);
});

// A camera at tile 0 looking along -Z.
function frustumOf(camera) {
  camera.updateMatrixWorld();
  return new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
}

test('instances out of view are not drawn but stay placed', () => {
  const props = makeProps();
  props.update(0, 0);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.5, 1000);
  camera.position.set(50, 10, 50);
  // Z of every plain prop drawn; the camera's tile has one at z = 60, within reach of the margin either way.
  const drawnDepths = () => {
    props.draw(frustumOf(camera));
    const m = new THREE.Matrix4();
    return Array.from({ length: props.meshes[1].count }, (_, i) => {
      props.meshes[1].getMatrixAt(i, m);
      return m.elements[14];
    });
  };
  const ahead = drawnDepths();
  assert.ok(ahead.includes(-140), `${ahead}`);
  assert.ok(ahead.every((z) => z <= 60), `behind the camera drawn: ${ahead}`);
  assert.equal(props.items.filter((it) => it.variant === 1).length, 25);

  // Turned round, the ones behind are back.
  camera.rotation.y = Math.PI;
  const behind = drawnDepths();
  assert.ok(behind.includes(160), `${behind}`);
  assert.ok(behind.every((z) => z >= 60), `ahead still drawn: ${behind}`);
});

test('bounds cover both details, swaying tips and turning sails', () => {
  const box = new THREE.BoxGeometry(2, 2, 2);
  const tall = new THREE.BoxGeometry(2, 6, 2);
  assert.ok(Math.abs(propBounds([box, tall]).radius - Math.hypot(1, 3, 1)) < 1e-6);

  const swaying = box.clone();
  swaying.setAttribute('sway', new THREE.Float32BufferAttribute(new Array(swaying.attributes.position.count).fill(2), 1));
  assert.ok(propBounds([swaying]).radius >= Math.hypot(1 + 2, 1, 1 + 1.2) - 1e-6);

  // A blade tip 5 units out from a hub at height 4 sweeps down to -1 and across to ±5.
  const blade = new THREE.BufferGeometry();
  blade.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 9, 0, 0.5, 9, 0], 3));
  blade.setAttribute('pivot', new THREE.Float32BufferAttribute([0, 4, 4], 1));
  const sphere = propBounds([blade]);
  for (const point of [[0, -1, 0], [5, 4, 0], [-5, 4, 0], [0, 9, 0]]) {
    assert.ok(sphere.distanceToPoint(new THREE.Vector3(...point)) < 0.03, `${point} outside`);
  }
});

// Everything a TiledProps drew, one string per instance: which mesh and its matrix.
function drawn(props) {
  return new Set([...props.meshes, ...(props.farMeshes === props.meshes ? [] : props.farMeshes)].flatMap((mesh, n) =>
    Array.from({ length: mesh.count }, (_, i) => `${n}:${mesh.instanceMatrix.array.slice(i * 16, i * 16 + 16).join(',')}`)));
}

// Whether any vertex of an instance (as drawn() lists it) lies inside the frustum.
function onScreen(props, instance, frustum) {
  const [n, values] = instance.split(':');
  const mesh = [...props.meshes, ...props.farMeshes][n];
  const matrix = new THREE.Matrix4().fromArray(values.split(',').map(Number));
  const { position } = mesh.geometry.attributes;
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    if (frustum.containsPoint(point.fromBufferAttribute(position, i).applyMatrix4(matrix))) return true;
  }
  return false;
}

test('culling leaves out nothing the camera can see, in either terrain scene', () => {
  for (const id of ['islands', 'candy']) {
    const world = new World(new THREE.Scene(), SCENES[id], { phase: 0.25 });
    const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.5, 2600);
    for (const [x, y, z, heading, pitch] of [
      [0, 120, 0, 0, 0], [840, 40, -420, Math.PI / 2, 0.1], [-1300, 250, 900, Math.PI, -0.4], [2000, 15, 2000, -2.2, 0.3],
    ]) {
      camera.position.set(x, y, z);
      camera.rotation.set(pitch, heading, 0.3, 'YXZ');
      world.update(0, camera, camera.position);
      const frustum = frustumOf(camera);
      for (const props of [world.land, world.clouds]) {
        const culled = drawn(props);
        // Without a frustum every placed instance is drawn, as before culling existed.
        props.draw(null, camera.position);
        const everything = drawn(props);
        assert.equal(everything.size, props.items.length);
        assert.ok(culled.size < everything.size, `${id}: nothing culled`);
        for (const instance of culled) assert.ok(everything.has(instance), `${id}: drew an instance that is not placed`);
        const missing = [...everything].filter((instance) => !culled.has(instance) && onScreen(props, instance, frustum));
        assert.deepEqual(missing, [], `${id}: visible instances culled at (${x}, ${y}, ${z})`);
      }
    }
    world.dispose();
  }
});
