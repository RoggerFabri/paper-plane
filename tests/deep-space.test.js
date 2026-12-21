import test from 'node:test';
import assert from 'node:assert/strict';
import { SPACE_ROUTE, EARTH, SPACE_LANDMARKS } from '../src/deep-space.js';

// Distance from a point to a segment (the closed route includes the wrap leg).
function legDistance(p, a, b) {
  const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2];
  const t = Math.max(0, Math.min(1, ((p.x - a[0]) * ax + (p.y - a[1]) * ay + (p.z - a[2]) * az) / (ax * ax + ay * ay + az * az)));
  return Math.hypot(p.x - (a[0] + ax * t), p.y - (a[1] + ay * t), p.z - (a[2] + az * t));
}

test('Earth companion clears every route leg by its radius plus 30', () => {
  let min = Infinity;
  for (let i = 0; i < SPACE_ROUTE.length; i++) {
    min = Math.min(min, legDistance(EARTH, SPACE_ROUTE[i], SPACE_ROUTE[(i + 1) % SPACE_ROUTE.length]));
  }
  assert.ok(min >= EARTH.radius + 30, `closest leg is ${min.toFixed(1)} units, need ${EARTH.radius + 30}`);
});

test('Earth and Moon both reveal by proximity as the pair', () => {
  const near = SPACE_LANDMARKS.filter((d) => d.kind === 'near').map((d) => d.name);
  assert.deepEqual(near, ['Earth', 'Moon']);
});