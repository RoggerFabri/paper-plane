import test from 'node:test';
import assert from 'node:assert/strict';
import { cloudGeometry } from '../src/geometry.js';

const DEF = { colors: [0xffffff], puffs: [5, 8] };

function bbox(g) {
  g.computeBoundingBox();
  return g.boundingBox;
}

test('the same seed always builds the same cloud', () => {
  const a = cloudGeometry(3, DEF, 1);
  const b = cloudGeometry(3, DEF, 1);
  assert.deepEqual(a.getAttribute('position').array, b.getAttribute('position').array);
  assert.deepEqual(a.getAttribute('color').array, b.getAttribute('color').array);
});

test('far and near detail keep the same shape and colours', () => {
  const near = cloudGeometry(17, DEF, 1);
  const far = cloudGeometry(17, DEF, 0);
  const nb = bbox(near);
  const fb = bbox(far);
  // Jitter pokes detail-1 edge vertices a little past the detail-0 hull, so parity is
  // visual, not exact: the far cloud may differ by at most a jitter's width.
  for (const k of ['min', 'max']) {
    for (const a of ['x', 'y', 'z']) {
      assert.ok(Math.abs(nb[k][a] - fb[k][a]) < 0.15, `${k}.${a}: ${nb[k][a]} != ${fb[k][a]}`);
    }
  }
  // The gradient rides the cluster bounds, so both details land in the same shaded range.
  for (const g of [near, far]) {
    const col = g.getAttribute('color');
    for (let i = 0; i < col.array.length; i++) {
      assert.ok(col.array[i] >= 0.77 && col.array[i] <= 1.0001, `shade out of range: ${col.array[i]}`);
    }
  }
});

test('clouds are lit from above: brighter on top, shaded below', () => {
  const g = cloudGeometry(29, DEF, 1);
  const pos = g.getAttribute('position');
  const col = g.getAttribute('color');
  const box = bbox(g);
  const mid = (box.min.y + box.max.y) / 2;
  let top = 0;
  let topN = 0;
  let bottom = 0;
  let bottomN = 0;
  for (let i = 0; i < pos.count; i++) {
    const lum = col.getX(i) + col.getY(i) + col.getZ(i);
    if (pos.getY(i) > mid) { top += lum; topN++; } else { bottom += lum; bottomN++; }
  }
  assert.ok(topN > 0 && bottomN > 0);
  assert.ok(top / topN > bottom / bottomN * 1.05, `top ${top / topN} not brighter than bottom ${bottom / bottomN}`);
});

test('the cluster has a flat-ish bottom and a domed top', () => {
  const g = cloudGeometry(3, DEF, 1);
  const box = bbox(g);
  const height = box.max.y - box.min.y;
  const width = box.max.x - box.min.x;
  assert.ok(height < width * 0.75, `height ${height} too tall for width ${width}`);
  // Vertices pile up near the bottom line instead of hanging below it.
  const pos = g.getAttribute('position');
  let nearBottom = 0;
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) < box.min.y + height * 0.3) nearBottom++;
  assert.ok(nearBottom / pos.count > 0.25, `only ${nearBottom / pos.count} of vertices near the base`);
});