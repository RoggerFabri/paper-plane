import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLIGHT, createFlightState, stepFlight } from '../src/flight.js';
import { SPEED_FADE, createSpeedFade, stepSpeedFade } from '../src/speed-fade.js';

const DT = 1 / 60;

// Level flight settled at `from` throttle, then the throttle jumps to `to`: the opacity wanted on each frame.
function scroll(from, to, seconds) {
  const cruise = (throttle) => FLIGHT.minSpeed + (FLIGHT.maxSpeed - FLIGHT.minSpeed) * throttle;
  const flight = { ...createFlightState(), speed: cruise(from) };
  const fade = createSpeedFade(flight.speed);
  const frames = [];
  for (let t = DT; t <= seconds; t += DT) {
    stepFlight(flight, { bank: 0, pitch: 0, throttle: to }, DT);
    frames.push({ t, opacity: stepSpeedFade(fade, flight.speed, DT), left: Math.abs(cruise(to) - flight.speed) });
  }
  return frames;
}

test('the speed bar stays dim at a steady speed', () => {
  assert.ok(scroll(0.4, 0.4, 5).every((f) => f.opacity === SPEED_FADE.dim));
});

test('one wheel notch, faster or slower, brightens the speed bar at once', () => {
  assert.equal(scroll(0.4, 0.55, 0.1)[0].opacity, 1);
  assert.equal(scroll(0.4, 0.25, 0.1)[0].opacity, 1);
});

test('the speed bar holds after the last change, then dims', () => {
  const fade = createSpeedFade(30);
  assert.equal(stepSpeedFade(fade, 31, DT), 1);
  let held = 0;
  while (stepSpeedFade(fade, 31, DT) === 1) held += DT;
  assert.ok(Math.abs(held - SPEED_FADE.hold) < 3 * DT, `held ${held.toFixed(2)} s`);
});

test("a full scroll dims during the glide's slow tail, not after it", () => {
  const frames = scroll(0.4, 1, 12);
  const dimAt = frames.findIndex((f) => f.opacity === SPEED_FADE.dim);
  const { t, left } = frames[dimAt];
  assert.ok(t < 6.5, `dims at ${t.toFixed(1)} s`);
  assert.ok(left > 0 && left < 0.03 * (FLIGHT.maxSpeed - FLIGHT.minSpeed), `${left.toFixed(2)} units short of cruise`);
  assert.ok(frames.slice(dimAt).every((f) => f.opacity === SPEED_FADE.dim), 'never brightens again');
});
