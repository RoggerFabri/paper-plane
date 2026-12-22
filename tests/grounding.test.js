import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { aoFactor, hash2, rng } from '../src/geometry.js';
import { blobAlpha, blobPose, BLOB_LIFT } from '../src/blobs.js';
import { TiledProps, GROW, World } from '../src/world.js';
import { SCENES } from '../src/scenes.js';

test('occlusion is darkest at the foot and gone above its reach', () => {
  assert.equal(aoFactor(-5, 1, 4, 0.6), 0.6);
  assert.equal(aoFactor(1, 1, 4, 0.6), 0.6);
  assert.equal(aoFactor(5, 1, 4, 0.6), 1);
  assert.equal(aoFactor(50, 1, 4, 0.6), 1);
  let last = 0.6;
  for (let y = 1.5; y < 5; y += 0.5) {
    const f = aoFactor(y, 1, 4, 0.6);
    assert.ok(f > last && f < 1, `${f} at ${y}`);
    last = f;
  }
});

test('a disc fades out before its octagon edge', () => {
  assert.equal(blobAlpha(0), 1);
  assert.equal(blobAlpha(Math.cos(Math.PI / 8)), 0);
  assert.equal(blobAlpha(1), 0);
});

// How far above the ground each point of a posed disc (centre and rim) is.
function clearances({ position, rotation, scale }, height) {
  const matrix = new THREE.Matrix4().compose(position, rotation, scale);
  const points = [new THREE.Vector3()];
  for (let i = 0; i < 8; i++) points.push(new THREE.Vector3(Math.cos(i * Math.PI / 4), 0, Math.sin(i * Math.PI / 4)));
  return points.map((p) => p.applyMatrix4(matrix)).map((p) => p.y - height(p.x, p.z));
}

test('a disc lies on flat ground, lifted off it', () => {
  const pose = blobPose(10, -20, 6, () => 7);
  assert.deepEqual(pose.position.toArray(), [10, 7 + BLOB_LIFT, -20]);
  assert.deepEqual(pose.rotation.toArray(), [0, 0, 0, 1]);
  assert.deepEqual(pose.scale.toArray(), [6, 6, 6]);
});

test('a disc tilts with a slope and never dips under it, nor under the sides of a hollow', () => {
  const slope = (x, z) => 0.6 * x - 0.3 * z;
  for (const gap of clearances(blobPose(4, 4, 10, slope), slope)) {
    assert.ok(gap > 0.3 && gap < 1, `${gap} above a slope`);
  }
  const hollow = (x, z) => (x * x + z * z) / 40;
  for (const gap of clearances(blobPose(0, 0, 10, hollow), hollow)) assert.ok(gap > 0.3, `${gap} above a hollow`);
});

test('Candy has one disc under each prop with a footprint within a tile of the player, none further out', () => {
  const { footprints } = SCENES.candy.ground.props();
  const world = new World(new THREE.Scene(), SCENES.candy, { phase: 0.25 });
  try {
    for (const [x, z] of [[0, 0], [1500, 1800]]) {
      const { land } = world;
      land.update(x, z);
      land.tick(GROW);
      land.draw();
      // The player's tile and its eight neighbours, placed again from their seeds.
      const shaded = [];
      for (let tz = -1; tz <= 1; tz++) {
        for (let tx = -1; tx <= 1; tx++) {
          const cx = Math.floor(x / land.tileSize) + tx, cz = Math.floor(z / land.tileSize) + tz;
          const items = land.place(rng(hash2(cx, cz, land.salt)), cx * land.tileSize, cz * land.tileSize, land.tileSize);
          shaded.push(...items.filter((it) => footprints[it.variant]));
        }
      }
      const mesh = land.decalMesh;
      assert.ok(shaded.length > 0 && shaded.length < land.items.length);
      assert.equal(mesh.count, shaded.length);
      assert.ok(mesh.count <= mesh.instanceMatrix.count, `${mesh.count} discs overflow the buffer`);
      const matrix = new THREE.Matrix4();
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        const { position, scale } = shaded[i];
        // The lift along a tilted normal moves the centre sideways by less than itself.
        assert.ok(Math.hypot(matrix.elements[12] - position.x, matrix.elements[14] - position.z) <= BLOB_LIFT, `disc ${i} is elsewhere`);
        assert.ok(Math.abs(Math.hypot(...matrix.elements.slice(0, 3)) - footprints[shaded[i].variant] * scale.x) < 1e-3);
      }
    }
  } finally {
    world.dispose();
  }
});

test('a disc grows in with its prop', () => {
  const material = new THREE.MeshBasicMaterial();
  const props = new TiledProps(new THREE.Group(), {
    tileSize: 100, radius: 2, salt: 1, material, variants: [new THREE.BoxGeometry()],
    place: (rand, x0, z0) => [{ variant: 0, position: new THREE.Vector3(x0 + 20, 0, z0 + 20), rotation: new THREE.Quaternion(), scale: new THREE.Vector3(8, 8, 8), ring: 1 }],
    decal: { geometry: new THREE.CircleGeometry(1, 8), material, ring: 1, capacity: 25, pose: (it) => blobPose(it.position.x, it.position.z, 5, () => 0) },
  });
  // Radius of the disc drawn under the prop at (x, 20).
  const discAt = (x) => {
    props.draw();
    const m = new THREE.Matrix4();
    for (let i = 0; i < props.decalMesh.count; i++) {
      props.decalMesh.getMatrixAt(i, m);
      if (m.elements[12] === x && m.elements[14] === 20) return Math.hypot(...m.elements.slice(0, 3));
    }
    return undefined;
  };
  props.update(0, 0);
  assert.equal(discAt(20), 5);
  props.update(100, 0); // unlocks the column at x = 200
  assert.equal(discAt(220), 0);
  props.tick(GROW / 2);
  assert.ok(discAt(220) > 0 && discAt(220) < 5);
  props.tick(GROW);
  assert.ok(Math.abs(discAt(220) - 5) < 1e-6);
});
