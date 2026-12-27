// Candy's ground follows the plane as one moving mesh. What is drawn must look like fixed hills all the same.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Landmass } from '../src/landmass.js';
import { SCENES } from '../src/scenes.js';

const { ground } = SCENES.candy;

// The surface the vertex shader draws, frozen as it is now: height and colour at world (x, z), read from the triangles.
function drawn(lm) {
  const { attributes: a, index: { array: tris } } = lm.mesh.geometry;
  const { position: p, slide } = a;
  const { cx, cz } = lm.centre, focus = lm.focus.value;
  const values = Array.from({ length: p.count }, (_, v) => {
    const away = Math.max(Math.abs(p.getX(v) - focus.x), Math.abs(p.getZ(v) - focus.y));
    const s = THREE.MathUtils.smoothstep(away, slide.getX(v), slide.getY(v));
    const mix = (from, to) => from + (to - from) * s;
    return [mix(a.heights.getX(v), a.heights.getY(v)), ...['getX', 'getY', 'getZ'].map((c) => mix(a.color[c](v), a.slidColor[c](v)))];
  });
  // Triangles by the 112-unit square they lie in.
  const squares = new Map();
  const square = (x, z) => `${Math.floor(x / 112)},${Math.floor(z / 112)}`;
  for (let t = 0; t < tris.length; t += 3) {
    const [i, j, k] = tris.subarray(t, t + 3);
    const key = square((p.getX(i) + p.getX(j) + p.getX(k)) / 3, (p.getZ(i) + p.getZ(j) + p.getZ(k)) / 3);
    if (!squares.has(key)) squares.set(key, []);
    squares.get(key).push([i, j, k]);
  }
  return (wx, wz) => {
    const x = wx - cx, z = wz - cz;
    for (const [i, j, k] of squares.get(square(x, z)) ?? []) {
      const ax = p.getX(i), az = p.getZ(i), bx = p.getX(j), bz = p.getZ(j), ex = p.getX(k), ez = p.getZ(k);
      const d = (bz - ez) * (ax - ex) + (ex - bx) * (az - ez);
      const u = ((bz - ez) * (x - ex) + (ex - bx) * (z - ez)) / d, w = ((ez - az) * (x - ex) + (ax - ex) * (z - ez)) / d;
      if (u < -1e-9 || w < -1e-9 || u + w > 1 + 1e-9) continue;
      return values[i].map((value, c) => value * u + values[j][c] * w + values[k][c] * (1 - u - w));
    }
    return assert.fail(`no ground at ${wx}, ${wz}`);
  };
}

const FLIGHTS = { 'straight on': [0, -1], 'at an angle': [-0.6, -0.8] };
const SPEED = 70, DT = 0.05; // the fastest the plane flies, at the longest frame main.js steps

for (const [name, [dx, dz]] of Object.entries(FLIGHTS)) {
  test(`the ground does not jump when the mesh moves on, flying ${name}`, (t) => {
    const lm = new Landmass(new THREE.Group(), ground);
    let x = -300, z = 450, moves = 0, worst = 0, worstTint = 0;
    lm.update(x, z);
    for (let frame = 0; frame < 400; frame++) {
      x += dx * SPEED * DT;
      z += dz * SPEED * DT;
      const { centre } = lm;
      // The same moment on the old and the new mesh: only the swap may show, not the plane's own movement.
      lm.focus.value.set(x - centre.cx, z - centre.cz);
      const before = lm.job ? drawn(lm) : null;
      lm.update(x, z);
      if (lm.centre === centre) continue;
      moves++;
      const after = drawn(lm);
      for (let k = 0; k < 1500; k++) {
        // All round the plane, as far as the fog lets you see.
        const r = 1500 * Math.sqrt((k * 0.618034) % 1), a = k * 2.399963;
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        const p = before(px, pz), q = after(px, pz);
        worst = Math.max(worst, Math.abs(p[0] - q[0]));
        worstTint = Math.max(worstTint, ...[1, 2, 3].map((c) => Math.abs(p[c] - q[c])));
      }
    }
    t.diagnostic(`${moves} moves: worst jump ${worst.toFixed(4)} units, worst colour change ${worstTint.toFixed(4)}`);
    assert.ok(moves >= 10, `only ${moves} moves`);
    assert.ok(worst < 0.01, `the ground jumps ${worst} units`);
    assert.ok(worstTint < 0.01, `a colour jumps by ${worstTint}`);
  });
}

test('the mesh has no gaps: every edge inside it is shared by two triangles', () => {
  const { index: { array: tris }, attributes: { position: p } } = new Landmass(new THREE.Group(), ground).mesh.geometry;
  const place = (v) => `${p.getX(v)},${p.getZ(v)}`;
  const edges = new Map();
  let area = 0;
  for (let t = 0; t < tris.length; t += 3) {
    const [i, j, k] = tris.subarray(t, t + 3);
    const up = (p.getZ(j) - p.getZ(i)) * (p.getX(k) - p.getX(i)) - (p.getX(j) - p.getX(i)) * (p.getZ(k) - p.getZ(i));
    assert.ok(up > 0, 'a triangle faces down');
    area += up / 2;
    for (const [a, b] of [[i, j], [j, k], [k, i]]) {
      const key = [place(a), place(b)].sort().join('|');
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  const { max: { x: reach } } = new THREE.Box3().setFromBufferAttribute(p);
  assert.ok(Math.abs(area - (2 * reach) ** 2) < 1, 'the triangles overlap or leave a hole');
  for (const [key, n] of edges) {
    if (n === 2) continue;
    const [[ax, az], [bx, bz]] = key.split('|').map((s) => s.split(',').map(Number));
    assert.ok((ax === bx && Math.abs(ax) === reach) || (az === bz && Math.abs(az) === reach), `${n} triangles at ${key}`);
  }
});

test('preparing the next mesh costs little per frame and reuses what is there', () => {
  let asked = 0;
  const lm = new Landmass(new THREE.Group(), { ...ground, height: (x, z) => { asked++; return ground.height(x, z); } });
  lm.update(0, 0);
  assert.equal(lm.job, null, 'the first one is there at once');
  const all = asked;
  asked = 0;
  let most = 0;
  for (let z = 0; z >= -112; z--) {
    const before = asked;
    lm.update(0, z);
    most = Math.max(most, asked - before);
  }
  assert.deepEqual([lm.centre.cz, lm.job], [-112, null]);
  assert.ok(asked > 0 && asked < all / 5, `${asked} heights for a step, ${all} for a whole mesh`);
  assert.ok(most <= 903, `${most} heights in one frame`);
});

test('a mesh that flew somewhere is the same as one built there', () => {
  const flown = new Landmass(new THREE.Group(), ground), built = new Landmass(new THREE.Group(), ground);
  for (let k = 0; k <= 300; k++) flown.update(k * 1.5, k * -2);
  while (flown.job) flown.update(450, -600);
  built.update(450, -600);
  assert.deepEqual(flown.centre, built.centre);
  for (const name of ['heights', 'color', 'slidColor']) {
    assert.deepEqual(flown.mesh.geometry.attributes[name].array, built.mesh.geometry.attributes[name].array, name);
  }
});
