import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { sunDirection, settingPhase, createLook, sampleLook } from '../src/daynight.js';
import { SCENES } from '../src/scenes.js';
import { World } from '../src/world.js';
import { timeMode, nextTimeMode, launchClock, timeLabel, applyTimeMode } from '../src/clock.js';

test('the sun rises in the east, peaks at noon, sets in the west and is down at midnight', () => {
  const v = new THREE.Vector3();
  assert.ok(sunDirection(0, v).x > 0.99 && Math.abs(v.y) < 1e-9);
  assert.ok(sunDirection(0.25, v).y > 0.8);
  assert.ok(sunDirection(0.5, v).x < -0.99 && Math.abs(v.y) < 1e-9);
  assert.ok(sunDirection(0.75, v).y < -0.8);
});

test('settingPhase puts the setting sun at the requested height', () => {
  const v = new THREE.Vector3();
  for (const e of [0.05, 0.2, 0.5]) {
    const phase = settingPhase(e);
    assert.ok(phase > 0.25 && phase < 0.5);
    assert.ok(Math.abs(sunDirection(phase, v).y - e) < 1e-9, `e=${e} got ${v.y}`);
  }
});

// Only the terrain scenes have sky looks; Deep Space has none (its view is fixed).
for (const [id, { looks }] of Object.entries(SCENES).filter(([, def]) => def.looks)) {
  test(`${id}: looks blend, stars fade with the sun, full sun light at midday`, () => {
    const look = createLook();
    if (id === 'islands') assert.equal(sampleLook(-0.9, look, looks).stars, 1);
    assert.equal(sampleLook(0.9, look, looks).stars, 0);
    assert.ok(sampleLook(0.9, look, looks).lightI > sampleLook(0.2, createLook(), looks).lightI);
    const mid = sampleLook(0.07, createLook(), looks);
    assert.ok(mid.stars > 0 && mid.stars < 0.35);
  });
}

// ---------------------------------------------------------------- the menu's Time button (src/clock.js)

const camera = new THREE.PerspectiveCamera();
const focus = new THREE.Vector3();
const step = (world, seconds) => { for (let t = 0; t < seconds; t += 1) world.update(1, camera, focus); };

test('Islands time modes cycle in order, wrap, and an unknown stored id falls back to the first', () => {
  assert.equal(timeMode(SCENES.islands, 'junk').id, '10min');
  assert.equal(timeMode(SCENES.islands, null).id, '10min');
  assert.equal(nextTimeMode(SCENES.islands, null).id, '10min');
  let id = 'night';
  const seen = [];
  for (let i = 0; i < 6; i++) { id = nextTimeMode(SCENES.islands, id).id; seen.push(id); }
  assert.deepEqual(seen, ['10min', '30min', 'sunset', 'noon', 'night', '10min']);
});

test('Candy Time cycles only its two presets, and an old mode id falls back to Noon', () => {
  assert.equal(nextTimeMode(SCENES.candy, null).id, 'noon');
  assert.equal(nextTimeMode(SCENES.candy, 'noon').id, 'sunset');
  assert.equal(nextTimeMode(SCENES.candy, 'sunset').id, 'noon');
  assert.equal(timeMode(SCENES.candy, 'night').id, 'noon');
});

test('Islands launch: the stored mode is remembered, a day override replaces it for this launch, a phase sets the start', () => {
  assert.deepEqual(launchClock(SCENES.islands, 'noon', undefined, undefined), { modeId: 'noon', dayLength: Infinity, phase: 0.25 });
  assert.equal(launchClock(SCENES.islands, 'junk', undefined, undefined).modeId, '10min');
  const custom = launchClock(SCENES.islands, 'night', 45, 0.1);
  assert.equal(custom.modeId, null);
  assert.equal(custom.dayLength, 45);
  assert.equal(custom.phase, 0.1);
  assert.equal(timeLabel(SCENES.islands, custom.modeId, custom.dayLength), 'Time: 45s');
  assert.deepEqual(launchClock(SCENES.islands, 'night', undefined, 0.25), { modeId: '10min', dayLength: 600, phase: 0.25 });
  assert.equal(launchClock(SCENES.islands, '10min', undefined, 0.9).phase, 0.9);
});

test('Candy launch: an old Night or a custom day is rejected, only an exact preset phase overrides', () => {
  // The old Night (and any other non-preset id) falls back to the default, Noon.
  assert.deepEqual(launchClock(SCENES.candy, 'night', undefined, undefined), { modeId: 'noon', dayLength: Infinity, phase: 0.25 });
  // ?day never starts Candy's clock, and an unsupported phase — the old midnight hour — is rejected too.
  assert.deepEqual(launchClock(SCENES.candy, 'sunset', 45, undefined), { modeId: 'sunset', dayLength: Infinity, phase: 0.49 });
  assert.deepEqual(launchClock(SCENES.candy, 'sunset', 45, 0.75), { modeId: 'sunset', dayLength: Infinity, phase: 0.49 });
  // An exact supported phase picks that preset, overriding the stored one.
  assert.deepEqual(launchClock(SCENES.candy, 'sunset', undefined, 0.25), { modeId: 'noon', dayLength: Infinity, phase: 0.25 });
  assert.deepEqual(launchClock(SCENES.candy, null, undefined, 0.49), { modeId: 'sunset', dayLength: Infinity, phase: 0.49 });
  assert.equal(timeLabel(SCENES.candy, 'sunset', Infinity), 'Time: Sunset');
});

test('a running mode keeps the current phase and moves the clock at its day length', () => {
  const world = new World(new THREE.Scene(), SCENES.islands, { dayLength: 600, phase: 0.42 });
  applyTimeMode(world, timeMode(SCENES.islands, '30min'));
  assert.equal(world.phase, 0.42);
  assert.equal(world.dayLength, 1800);
  step(world, 90);
  assert.ok(Math.abs(world.phase - 0.47) < 1e-9, `phase ${world.phase}`);
});

test('a fixed mode jumps to its hour, refreshes the sky at once, and never advances', () => {
  const world = new World(new THREE.Scene(), SCENES.islands, { dayLength: 600, phase: 0 });
  applyTimeMode(world, timeMode(SCENES.islands, 'night'));
  assert.equal(world.phase, 0.75);
  assert.equal(world.dayLength, Infinity);
  // The sky is already night before update() gets a chance to blend it.
  assert.equal(world.look.stars, 1);
  assert.ok(world.stars.visible);
  assert.equal(world.daylight, 0);
  const t = world.time.value;
  step(world, 600);
  assert.equal(world.phase, 0.75);
  assert.ok(world.time.value > t, 'the clock froze instead of just the day-night phase');
});

test('Deep Space has one fixed mode: stored ids and day overrides fall back to it, and the phase never moves', () => {
  // What a launch from the old Islands Night (or a custom ?day) does: reject both, land on the preset.
  assert.deepEqual(launchClock(SCENES.space, 'night', 45, undefined), { modeId: 'space', dayLength: Infinity, phase: 0.75 });
  assert.equal(nextTimeMode(SCENES.space, 'space').id, 'space');
  const world = new World(new THREE.Scene(), SCENES.space, { dayLength: Infinity, phase: 0.75 });
  step(world, 600);
  assert.equal(world.phase, 0.75);
  // The fixed light keeps the plane fully lit; only the clock's phase is frozen, not the world's time.
  assert.equal(world.daylight, 1);
  assert.ok(world.time.value > 600 - 1);
  world.dispose();
});

test('Candy never advances: a live world stays frozen at its preset hour through updates and cycling', () => {
  // What a Candy launch with the old Night stored does: reject it, start frozen at Noon.
  const clock = launchClock(SCENES.candy, 'night', undefined, undefined);
  const world = new World(new THREE.Scene(), SCENES.candy, { dayLength: clock.dayLength, phase: clock.phase });
  step(world, 600);
  assert.equal(world.phase, 0.25);
  assert.ok(world.rainbow.visible, 'the rainbow trail shows at Noon');
  // The Time button: one cycle to Sunset jumps straight to the hour, and still never advances.
  applyTimeMode(world, nextTimeMode(SCENES.candy, clock.modeId));
  assert.equal(world.phase, 0.49);
  assert.equal(world.dayLength, Infinity);
  step(world, 600);
  assert.equal(world.phase, 0.49);
  assert.equal(world.rainbow.visible, false, 'the rainbow fades out with the setting sun');
  world.dispose();
});