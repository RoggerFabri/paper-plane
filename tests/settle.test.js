import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSettle, stepSettle, SETTLE } from '../src/settle.js';

const DEG = Math.PI / 180;
// Feeds 60 readings a second from `from` ms; returns when it settled, or null if it had not by `to`.
function run(s, from, to, pitchAt, fresh = () => true) {
  for (let now = from; now <= to; now += 1000 / 60) if (stepSettle(s, fresh(now), pitchAt(now), now)) return now;
  return null;
}
const shake = (now) => 25 * DEG * Math.sin(now / 40);

test('a sleeping remote never settles, however long it lies there', () => {
  assert.equal(run(createSettle(), 0, 60000, () => 0, () => false), null);
});

test('a remote held steady settles after the steady span, not on the first reading', () => {
  const at = run(createSettle(), 0, 5000, () => 12 * DEG);
  assert.ok(at >= SETTLE.steady && at < SETTLE.steady + 50, `settled at ${at}`);
});

test('a shake delays settling until the hand is steady again', () => {
  const at = run(createSettle(), 0, 5000, (now) => (now < 600 ? shake(now) : 5 * DEG));
  assert.ok(at >= 600 + SETTLE.steady - 20 && at < SETTLE.limit, `settled at ${at}`);
});

test('a hand that never steadies still takes off at the limit', () => {
  const at = run(createSettle(), 0, 10000, shake);
  assert.ok(at >= SETTLE.limit && at < SETTLE.limit + 50, `settled at ${at}`);
});

test('falling asleep again starts the wait over', () => {
  const s = createSettle();
  assert.equal(run(s, 0, SETTLE.steady - 50, () => 0), null);
  assert.equal(run(s, SETTLE.steady, 3000, () => 0, () => false), null);
  const at = run(s, 3000, 6000, () => 0);
  assert.ok(at >= 3000 + SETTLE.steady, `settled at ${at}`);
});
