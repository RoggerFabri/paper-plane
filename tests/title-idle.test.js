import { test } from 'node:test';
import assert from 'node:assert/strict';
import { idleControls } from '../src/title-idle.js';

test('the title bank weaves both ways instead of drifting one way', () => {
  const banks = [];
  for (let t = 0; t < 60; t += 0.5) banks.push(idleControls(t).bank);
  assert.ok(banks.some((b) => b > 0.05), 'banks left');
  assert.ok(banks.some((b) => b < -0.05), 'banks right');
  // Zero-mean: integrating the bank over full periods must not spin the plane round.
  let sum = 0;
  for (let t = 0; t < 240; t += 0.25) sum += idleControls(t).bank * 0.25;
  assert.ok(Math.abs(sum) < 1, `heading drift ${sum.toFixed(2)} rad over 4 min`);
});

test('the bank stays gentle and the pitch stays small', () => {
  for (let t = 0; t < 120; t += 0.25) {
    const { bank, pitch, throttle } = idleControls(t);
    assert.ok(Math.abs(bank) <= 0.5, `bank ${bank}`);
    assert.ok(Math.abs(pitch) <= 0.1, `pitch ${pitch}`);
    assert.equal(throttle, 0.35);
  }
});