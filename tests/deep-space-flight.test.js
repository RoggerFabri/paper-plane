import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createFlightState, stepFlight, FLIGHT } from '../src/flight.js';
import { nudgeOffSpaceBodies } from '../src/space-flight.js';
import { Rings } from '../src/rings.js';

// Deep Space contact and ring-circuit behaviour, checked on real geometry:
// every assertion below measures positions, headings and speeds, not source text.

const CRUISE = { bank: 0, pitch: 0, throttle: 1 }; // full throttle holds speed at max
const distTo = (s, b) => Math.hypot(s.x - b.x, s.y - b.y, s.z - b.z);
const finite = (s) => Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.z)
  && Number.isFinite(s.heading) && Number.isFinite(s.pitch) && Number.isFinite(s.speed) && Number.isFinite(s.bank);

// A straight head-on run at a body: the plane must curve around it, never enter it,
// keep its speed and bank, and end up far away — identically on a second run.
function headOnRun(bodies, dt, frames) {
  const trace = [];
  const s = Object.assign(createFlightState(), { speed: FLIGHT.maxSpeed });
  let minDist = Infinity;
  for (let i = 0; i < frames; i++) {
    stepFlight(s, CRUISE, dt);
    nudgeOffSpaceBodies(s, bodies, dt);
    assert.ok(finite(s), `state went non-finite on frame ${i}`);
    assert.ok(s.speed >= FLIGHT.minSpeed && s.speed <= FLIGHT.maxSpeed, `speed left its range on frame ${i}`);
    for (const b of bodies) {
      const d = distTo(s, b);
      minDist = Math.min(minDist, d);
      assert.ok(d >= b.radius - 1e-6, `plane inside body (r=${b.radius}) on frame ${i}: d=${d}`);
    }
    trace.push([s.x, s.y, s.z, s.heading, s.pitch, s.speed, s.bank]);
  }
  return { s, trace, minDist };
}

test('head-on flight slides around a big body and escapes, deterministically', () => {
  const bodies = [{ x: 0, y: 60, z: -400, radius: 40 }];
  const first = headOnRun(bodies, 1 / 30, 600);
  const second = headOnRun(bodies, 1 / 30, 600);
  assert.deepEqual(second.trace, first.trace, 'same inputs produced different trajectories');
  assert.ok(first.minDist < 45, 'run never came near the body — test is vacuous');
  assert.ok(distTo(first.s, bodies[0]) > 40 + 80, 'plane never escaped the body');
  assert.equal(first.s.bank, 0, 'bank was touched');
});

test('a dead-centre hit still escapes within repeated frames, deterministically', () => {
  const bodies = [{ x: 0, y: 60, z: -400, radius: 40 }];
  const start = (s) => Object.assign(s, { x: 0, y: 60, z: -400, speed: FLIGHT.maxSpeed });
  const run = () => {
    const s = start(createFlightState());
    for (let i = 0; i < 600; i++) {
      stepFlight(s, CRUISE, 1 / 30);
      nudgeOffSpaceBodies(s, bodies, 1 / 30);
      assert.ok(distTo(s, bodies[0]) >= 40 - 1e-6, `inside body on frame ${i}`);
    }
    return [s.x, s.y, s.z, s.heading, s.pitch];
  };
  assert.deepEqual(run(), run(), 'centre hit is not deterministic');
  const s = start(createFlightState());
  for (let i = 0; i < 600; i++) { stepFlight(s, CRUISE, 1 / 30); nudgeOffSpaceBodies(s, bodies, 1 / 30); }
  assert.ok(distTo(s, bodies[0]) > 40 + 80, 'plane stuck at the centre');
});

test('a graze slides across the surface: tangent kept, heading barely moves, no teleport', () => {
  const b = { x: 30, y: 60, z: 0, radius: 20 };
  // Start ahead of the body and pass just inside the padded shell (offset 21 vs 22):
  // a graze the cushion turns into a gentle slide.
  const s = Object.assign(createFlightState(), { x: 9, z: 30, speed: FLIGHT.maxSpeed });
  let minDist = Infinity, maxStep = 0, engaged = false;
  let lx = s.x, ly = s.y, lz = s.z;
  for (let i = 0; i < 300; i++) {
    stepFlight(s, CRUISE, 1 / 30);
    engaged = nudgeOffSpaceBodies(s, [b], 1 / 30) || engaged;
    const d = distTo(s, b);
    minDist = Math.min(minDist, d);
    maxStep = Math.max(maxStep, Math.hypot(s.x - lx, s.y - ly, s.z - lz));
    lx = s.x; ly = s.y; lz = s.z;
    assert.ok(d >= b.radius - 1e-6, `inside body on frame ${i}`);
    assert.ok(Math.abs(s.heading) < 0.3, `graze bent the heading by ${s.heading} rad`);
    assert.ok(s.speed >= FLIGHT.minSpeed - 1e-9 && s.speed <= FLIGHT.maxSpeed + 1e-9, 'speed left its range');
  }
  // The pass must reach the contact machinery (padded shell plus one frame of travel);
  // the cushion is allowed to curve the plane onto a slide that never quite touches.
  assert.ok(engaged && minDist < 24.5, `graze never engaged the body (min dist ${minDist}) — test is vacuous`);
  assert.ok(s.z < -60, 'plane did not fly past the body');
  // Forward direction preserved: still heading away along -Z, not flipped around.
  const fz = -Math.cos(s.heading) * Math.cos(s.pitch);
  assert.ok(-fz > 0.97, 'graze flipped the plane around');
  assert.ok(maxStep <= FLIGHT.maxSpeed / 30 + 1.5, `position jumped ${maxStep} in one frame`);
});

test('bodies far from the path leave the flight state untouched', () => {
  const bodies = [{ x: 0, y: 60, z: -2000, radius: 40 }];
  const plain = createFlightState();
  const nudged = Object.assign(createFlightState(), {});
  for (let i = 0; i < 100; i++) {
    stepFlight(plain, CRUISE, 1 / 30);
    stepFlight(nudged, CRUISE, 1 / 30);
    assert.equal(nudgeOffSpaceBodies(nudged, bodies, 1 / 30), false);
  }
  assert.deepEqual(nudged, plain, 'nudge changed state with no contact');
});

test('one nudge on a deep head-on penetration: bounded turn, speed and bank kept', () => {
  const bodies = [{ x: 0, y: 60, z: -400, radius: 40 }];
  const s = { x: 0, y: 60, z: -390, heading: 0, pitch: 0, bank: 0.4, speed: 70 };
  assert.equal(nudgeOffSpaceBodies(s, bodies, 1 / 30), true);
  assert.equal(s.speed, 70, 'nudge changed speed');
  assert.equal(s.bank, 0.4, 'nudge changed bank');
  // 2 rad/s cap at dt=1/30 is 0.067 rad; anything near an instant snap fails this.
  assert.ok(Math.abs(s.heading) <= 0.1, `heading snapped by ${s.heading} rad in one frame`);
  assert.ok(Math.abs(s.pitch) <= 0.1, `pitch snapped by ${s.pitch} rad in one frame`);
  assert.ok(Math.abs(distTo(s, bodies[0]) - 42) < 1e-9, 'push-out did not land on the padded shell');
});

test('max flight step (dt .05 at full speed) cannot tunnel through a small body', () => {
  const bodies = [{ x: 0, y: 60, z: -100, radius: 6 }];
  const { s, minDist } = headOnRun(bodies, 0.05, 400);
  assert.ok(minDist < 8.5, 'run never reached the small body — test is vacuous');
  assert.ok(distTo(s, bodies[0]) > 60, 'plane passed through or stuck to the body');
});

test('a plane already leaving a body is not steered back toward it', () => {
  // Just past the padded shell (offset 23 vs shell 22, inside the reach cushion) and
  // flying away: the nudge may register contact but must not bend heading or pitch,
  // so leaving a body never clings.
  const b = { x: 30, y: 60, z: 0, radius: 20 };
  const s = { x: 7, y: 60, z: 0, heading: Math.PI / 2, pitch: 0, bank: 0.3, speed: 70 }; // flies -X, away
  assert.equal(nudgeOffSpaceBodies(s, [b], 1 / 30), true);
  assert.equal(s.heading, Math.PI / 2, 'leaving plane was steered');
  assert.equal(s.pitch, 0, 'leaving plane was pitched');
  assert.equal(s.bank, 0.3, 'bank was touched');
  assert.deepEqual([s.x, s.y, s.z], [7, 60, 0], 'position moved although outside the shell');
  // And a full fly-away keeps the straight line: distance grows every frame.
  let d = distTo(s, b);
  for (let i = 0; i < 120; i++) {
    stepFlight(s, { bank: 0, pitch: 0, throttle: 1 }, 1 / 30);
    nudgeOffSpaceBodies(s, [b], 1 / 30);
    const next = distTo(s, b);
    assert.ok(next > d, `distance shrank on frame ${i}: clinging to the body`);
    d = next;
  }
  assert.ok(d > 200, 'plane never got away');
});

test('the live head-on cling path turns sideways around the moon and escapes', () => {
  // Integrated Chromium run: nose-up input into a big moon head-on. The tangent off the
  // front face is nearly vertical, which the pitch limit cannot follow — the plane must
  // turn sideways around the body instead of riding its face forever.
  const moon = { x: -185, y: 115, z: -640, radius: 93.75 };
  const s = Object.assign(createFlightState(), { x: moon.x, y: moon.y, z: moon.z + moon.radius + 13, speed: FLIGHT.maxSpeed });
  const input = { bank: 0, pitch: 0.3407407407407408, throttle: 0.4 };
  let contact = false, prevHeading = s.heading;
  for (let i = 0; i < 105; i++) {
    stepFlight(s, input, 0.025);
    const speedBefore = s.speed;
    nudgeOffSpaceBodies(s, [moon], 0.025);
    assert.equal(s.speed, speedBefore, `nudge changed speed on frame ${i}`);
    const d = distTo(s, moon);
    assert.ok(d >= moon.radius - 1e-6, `inside moon on frame ${i}`);
    if (d < moon.radius + 2.5) contact = true;
    // Bank stays 0, so any heading change comes from the nudge: bounded, never a snap.
    const dh = Math.abs(s.heading - prevHeading);
    assert.ok(dh <= 2 * 0.025 + 1e-9, `heading jumped ${dh} rad in one frame`);
    prevHeading = s.heading;
  }
  assert.ok(contact, 'path never touched the moon — test is vacuous');
  assert.ok(distTo(s, moon) > moon.radius + 20, `still clinging at frame 105 (d=${distTo(s, moon).toFixed(1)})`);
  assert.ok(Math.abs(s.heading) <= 2.2, `turn was not modest (${s.heading} rad)`);
});

test('two bodies on the path: the plane stays out of both and gets free', () => {
  const bodies = [{ x: 0, y: 60, z: -100, radius: 15 }, { x: 0, y: 60, z: -170, radius: 15 }];
  const s = Object.assign(createFlightState(), { speed: FLIGHT.maxSpeed });
  for (let i = 0; i < 900; i++) {
    stepFlight(s, CRUISE, 1 / 30);
    nudgeOffSpaceBodies(s, bodies, 1 / 30);
    for (const b of bodies) assert.ok(distTo(s, b) >= b.radius - 1e-6, `inside body on frame ${i}`);
  }
  assert.ok(distTo(s, bodies[0]) > 60, 'plane never escaped the first body');
});

// ---------------------------------------------------------------- rings on a route

// A closed square circuit; the space scene lays its rings out on this.
const CIRCUIT = [[0, 60, 0], [0, 60, -120], [100, 60, -120], [100, 60, 0]];
const routeStyle = () => ({
  geometry: () => new THREE.TorusGeometry(7, 0.75, 8, 28),
  target: { color: 0xffc83d },
  next: { color: 0xfff0c0 },
  confetti: false,
  route: CIRCUIT,
});
const at = (ring) => [ring.position.x, ring.position.y, ring.position.z];

test('route rings follow the authored circuit, aligned to the local path direction', () => {
  const rings = new Rings(new THREE.Scene(), routeStyle());
  rings.reset(createFlightState()); // spawn sits on circuit point 0
  assert.equal(rings.list.length, 3);
  assert.deepEqual(at(rings.current, 0), [0, 60, -120], 'first ring is not the next circuit point near the spawn');
  // Ring plane faces the path: torus axis (0,0,1) rotated by the ring must point along point1 -> point2 (+X).
  const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(rings.current.quaternion);
  assert.ok(axis.dot(new THREE.Vector3(1, 0, 0)) > 0.999, `ring axis ${axis.toArray()} not along the path`);

  // Fly the circuit: collect in order, wrapping around after the last point.
  const order = [[0, 60, -120], [100, 60, -120], [100, 60, 0], [0, 60, 0], [0, 60, -120], [100, 60, -120]];
  for (const [x, y, z] of order) {
    assert.equal(rings.update(new THREE.Vector3(x, y, z), 1 / 60, 0), 1, `no hit at (${x}, ${y}, ${z})`);
    assert.equal(rings.list.length, 3, 'ring list grew or shrank');
  }
  assert.deepEqual(at(rings.current, 0), [100, 60, 0], 'circuit did not loop back to the start');

  // Fixed circuit means fixed rings: a fresh instance lays out the same course, no randomness.
  const fresh = new Rings(new THREE.Scene(), routeStyle());
  fresh.reset(createFlightState());
  assert.deepEqual(fresh.list.map(at), [[0, 60, -120], [100, 60, -120], [100, 60, 0]]);
});

test('reset far from the initial start re-anchors to the nearby circuit point', () => {
  const rings = new Rings(new THREE.Scene(), routeStyle());
  // Mid-circuit at (0, 60, -100): nearest point is index 1, but the plane sits on it,
  // so the first ring lands on the next point instead — never back at the circuit start.
  rings.reset(Object.assign(createFlightState(), { x: 0, y: 60, z: -100 }));
  assert.deepEqual(at(rings.current, 0), [100, 60, -120], 'first ring not anchored near the reset position');
  assert.equal(rings.update(new THREE.Vector3(100, 60, -120), 1 / 60, 0), 1);
  assert.deepEqual(at(rings.current, 0), [100, 60, 0], 'circuit order broke after re-anchoring');
});

test('restart on the circuit leaves exactly three fresh rings', () => {
  const rings = new Rings(new THREE.Scene(), routeStyle());
  rings.reset(createFlightState());
  rings.update(new THREE.Vector3(0, 60, -120), 1 / 60, 0);
  rings.update(new THREE.Vector3(100, 60, -120), 1 / 60, 0);
  rings.reset(Object.assign(createFlightState(), { x: 100, y: 60, z: 0 }));
  assert.equal(rings.list.length, 3);
  const onRoute = new Set(CIRCUIT.map((p) => p.join(',')));
  for (const r of rings.list) assert.ok(onRoute.has(at(r, 0).join(',')), `ring at ${at(r, 0)} is off the circuit`);
  // Reset sits on circuit point 3, so the first ring is the next point: the circuit start.
  assert.deepEqual(at(rings.current, 0), [0, 60, 0], 'restart did not anchor to the next point');
});

test('a large flight step still collects the ring and advances the circuit', () => {
  const rings = new Rings(new THREE.Scene(), routeStyle());
  rings.reset(createFlightState());
  const plane = new THREE.Vector3(0, 60, -112); // 8 out: beyond the 7.7 catch radius
  assert.equal(rings.update(plane, 0.05, 0), 0);
  plane.z -= 3.5; // one max-size flight step
  assert.equal(rings.update(plane, 0.05, 0), 1, 'max step missed the ring');
  assert.deepEqual(at(rings.current, 0), [100, 60, -120], 'circuit did not advance after the hit');
});

test('clear() takes rings, bursts and sprinkles out of the scene, and reset lays the course again', () => {
  const scene = new THREE.Scene();
  const rings = new Rings(scene, { ...routeStyle(), confetti: true });
  rings.reset(createFlightState());
  assert.equal(rings.update(new THREE.Vector3(0, 60, -120), 1 / 60, 0), 1);
  assert.equal(rings.bursts.length, 1, 'no burst in flight to clear');
  assert.equal(rings.sprinkles.length, 1, 'no sprinkles in flight to clear');
  rings.clear();
  assert.equal(scene.children.length, 0, 'something is still in the scene after clear()');
  assert.equal(rings.list.length, 0);
  assert.equal(rings.bursts.length, 0);
  assert.equal(rings.sprinkles.length, 0);
  assert.equal(rings.current, undefined);
  // Quiet frames while clear, then reset picks the course up from the live flight position.
  assert.equal(rings.update(new THREE.Vector3(0, 60, -120), 1 / 60, 0), 0);
  rings.reset(Object.assign(createFlightState(), { x: 100, y: 60, z: 0 }));
  assert.equal(rings.list.length, 3);
  assert.deepEqual(at(rings.current, 0), [0, 60, 0], 'reset did not re-anchor to the next circuit point');
});

test('scenes without a route keep their original ring placement', () => {
  const rings = new Rings(new THREE.Scene(), {
    geometry: () => new THREE.TorusGeometry(7, 0.75, 8, 28),
    target: { color: 0xffc83d },
    next: { color: 0xfff0c0 },
    confetti: false,
  });
  rings.reset(createFlightState()); // origin, heading 0 (flies -Z)
  const first = rings.current.position;
  assert.ok(Math.abs(first.x) < 1e-9 && Math.abs(first.z + 110) < 1e-9 && Math.abs(first.y - 60) < 1e-9,
    `first ring moved to (${first.x}, ${first.y}, ${first.z})`);
  assert.equal(rings.current.rotation.y, 0);
  // The random layout's horizontal spacing stays 140..230 ahead; the height jitter is unchanged too.
  const next = rings.list[1].position;
  const d = Math.hypot(next.x - first.x, next.z - first.z);
  assert.ok(d >= 140 && d <= 230, `second ring spacing changed: ${d}`);
  assert.ok(next.y >= 25 && next.y <= 95, `second ring height changed: ${next.y}`);
});