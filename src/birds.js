// A few small flocks of birds (or butterflies) around the player: one InstancedMesh (one draw call, 12-14 triangles
// each). Flapping happens in the vertex shader (per-creature phase; birds glide now and then, butterflies never
// stop); flocks wander on slow curves and are moved to a spot far ahead of the player, inside the fog, once they
// fall too far behind.
// A flock the plane passes close to swirls up and settles again (see creature-reaction.js).
import * as THREE from 'three';
import { FLOCK_RADIUS, createDisturbance, disturb, swirlOffset } from './creature-reaction.js';

const FLOCK_SIZES = [5, 4, 6, 3];
const BIRD_COUNT = FLOCK_SIZES.reduce((a, b) => a + b, 0);
const RECYCLE_DIST = 900;
const SPAWN_MIN = 650;
const SPAWN_MAX = 850;
const MIN_ALT = 40;
const MAX_ALT = 200;
// No creature sits further than this from its flock's centre.
const FLOCK_SPREAD = 45;

const rand = (a, b) => a + Math.random() * (b - a);

// Body, tail and two swept two-piece wings, built around the origin facing -Z. Vertex colours darken the wing tips.
function birdGeometry() {
  const pos = [];
  const col = [];
  const tri = (a, b, c, ca, cb, cc) => { pos.push(...a, ...b, ...c); col.push(ca, ca, ca, cb, cb, cb, cc, cc, cc); };

  const nose = [0, 0, -0.55], tail = [0, 0, 0.5], top = [0, 0.1, -0.1], bottom = [0, -0.09, -0.1];
  const left = [-0.1, 0, -0.1], right = [0.1, 0, -0.1];
  const body = 0.85;
  tri(nose, top, right, body, body, body);
  tri(nose, right, bottom, body, body, body);
  tri(nose, bottom, left, body, body, body);
  tri(nose, left, top, body, body, body);
  tri(tail, right, top, body, body, body);
  tri(tail, bottom, right, body, body, body);
  tri(tail, left, bottom, body, body, body);
  tri(tail, top, left, body, body, body);
  tri([0, 0, 0.4], [-0.2, 0, 0.78], [0.2, 0, 0.78], 0.7, 0.7, 0.7);

  for (const s of [-1, 1]) {
    const rootF = [0, 0.02, -0.3], rootB = [0, 0.02, 0.3];
    const midF = [s * 0.5, 0.03, -0.2], midB = [s * 0.5, 0.03, 0.4];
    const tip = [s * 1, 0.04, 0.25];
    tri(rootF, rootB, midB, 1, 1, 0.95);
    tri(rootF, midB, midF, 1, 0.95, 0.95);
    tri(midF, midB, tip, 0.95, 0.95, 0.5);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

// A thin dark body and two wings of two lobes each (a broad fore-wing, a smaller hind-wing), facing -Z, half span 1.
function butterflyGeometry() {
  const pos = [];
  const col = [];
  const tri = (a, b, c, ca, cb, cc) => { pos.push(...a, ...b, ...c); col.push(ca, ca, ca, cb, cb, cb, cc, cc, cc); };
  const nose = [0, 0, -0.35], tail = [0, 0, 0.45], top = [0, 0.05, 0], left = [-0.05, 0, 0], right = [0.05, 0, 0];
  const body = 0.25;
  tri(nose, top, right, body, body, body);
  tri(nose, left, top, body, body, body);
  tri(tail, right, top, body, body, body);
  tri(tail, top, left, body, body, body);
  for (const s of [-1, 1]) {
    const a = [0, 0, -0.22], b = [s * 0.95, 0.02, -0.55], c = [s * 1, 0.02, 0], d = [0, 0, 0.05];
    tri(a, b, c, 1, 0.9, 0.9);
    tri(a, c, d, 1, 0.9, 1);
    const e = [s * 0.75, 0.02, 0.15], f = [s * 0.45, 0.02, 0.62], g = [0, 0, 0.35];
    tri(d, e, f, 1, 0.85, 0.85);
    tri(d, f, g, 1, 0.85, 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

// wingspan: half span in world units; speed: [min, max] flock speed; flap: [rate rad/s, amplitude]; glide: 1 to rest
// the wings now and then; tintEach: one colour per creature instead of per flock.
const CREATURES = {
  birds: {
    geometry: birdGeometry, tints: [0x3a424d, 0x8e96a1, 0xf4eee6, 0x56606c], tintEach: false,
    wingspan: 3.4, speed: [13, 19], flap: [4.5, 0.75], glide: 1,
  },
  butterflies: {
    geometry: butterflyGeometry, tints: [0xff7fb5, 0x8fd0ff, 0xffd36b, 0xb98cff, 0x7fe0b0, 0xff9f6b], tintEach: true,
    wingspan: 2.8, speed: [8, 12], flap: [11, 1.05], glide: 0,
  },
};

export class Birds {
  // kind: 'birds' or 'butterflies'.
  constructor(scene, kind) {
    const style = CREATURES[kind];
    this.scene = scene;
    this.style = style;
    const geo = style.geometry();
    const phase = new Float32Array(BIRD_COUNT);
    for (let i = 0; i < BIRD_COUNT; i++) phase[i] = Math.random() * Math.PI * 2;
    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 1));

    this.uniforms = { uTime: { value: 0 } };
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.uniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aPhase;\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float wingSpan = max(abs(position.x) - 0.12, 0.0);
          float glideWave = sin(uTime * 0.45 + aPhase * 0.37);
          float flapping = mix(1.0, smoothstep(-0.55, -0.2, glideWave), ${style.glide.toFixed(1)});
          float wingAngle = 0.12 + flapping * sin(uTime * ${style.flap[0].toFixed(2)} + aPhase) * ${style.flap[1].toFixed(2)};
          transformed.y += (wingSpan * 0.5 + wingSpan * wingSpan * 0.6) * wingAngle;`);
    };
    // The shader text differs per kind but onBeforeCompile's source doesn't; key the program cache by kind.
    material.customProgramCacheKey = () => `creatures-${kind}`;

    this.mesh = new THREE.InstancedMesh(geo, material, BIRD_COUNT);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);

    // Flocks and per-bird formation slots (side, back, up offsets in the flock's frame, in world units).
    this.flocks = [];
    this.slots = new Float32Array(BIRD_COUNT * 3);
    this.wobble = new Float32Array(BIRD_COUNT);
    this.scales = new Float32Array(BIRD_COUNT);
    const color = new THREE.Color();
    let n = 0;
    FLOCK_SIZES.forEach((size, f) => {
      this.flocks.push({
        first: n, size, x: 0, y: 0, z: 0, heading: 0, speed: rand(...style.speed), turn: 0, bank: 0,
        baseAlt: 0, phase: Math.random() * 100, weave: rand(0.05, 0.1),
        calm: createDisturbance(), awayX: 0, awayZ: 0,
      });
      for (let k = 0; k < size; k++, n++) {
        const side = k % 2 ? 1 : -1;
        const rank = Math.ceil(k / 2);
        this.slots[n * 3] = side * rank * 9 + rand(-3, 3) * (k ? 1 : 0);
        this.slots[n * 3 + 1] = rand(-3, 3);
        this.slots[n * 3 + 2] = rank * 8 + rand(-3, 3);
        this.wobble[n] = Math.random() * 100;
        this.scales[n] = style.wingspan * rand(0.88, 1.15);
        const tints = style.tints;
        color.set(tints[(style.tintEach ? n : f) % tints.length]).multiplyScalar(rand(0.92, 1.08));
        this.mesh.setColorAt(n, color);
      }
    });
    this.mesh.instanceColor.needsUpdate = true;

    this.time = 0;
    this.placed = false;
    this.fx = 0; this.fz = -1;          // smoothed direction the player is flying (xz)
    this.px = 0; this.pz = 0;           // player position last frame
    this._pos = new THREE.Vector3();
    this._scale = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
    this._euler = new THREE.Euler();
    this._matrix = new THREE.Matrix4();
    this._offset = { x: 0, y: 0, z: 0, yaw: 0, roll: 0 };
  }

  // Draws the first `density` share of the creatures.
  setDensity(density) {
    this.mesh.count = Math.floor(BIRD_COUNT * density);
  }

  // Puts a flock at a random spot at the given distance range, within `spread` radians of the player's direction.
  place(flock, focus, minDist, maxDist, spread) {
    flock.calm = createDisturbance();
    const a = Math.atan2(-this.fx, -this.fz) + rand(-spread, spread);   // bearing, 0 = towards -Z
    const d = rand(minDist, maxDist);
    flock.x = focus.x - Math.sin(a) * d;
    flock.z = focus.z - Math.cos(a) * d;
    flock.baseAlt = rand(MIN_ALT, MAX_ALT);
    flock.y = flock.baseAlt;
    // Head roughly towards the player's neighbourhood so the flock crosses the view instead of flying away.
    flock.heading = Math.atan2(-(focus.x - flock.x), -(focus.z - flock.z)) + rand(-1.2, 1.2);
  }

  // Starts, sustains or settles the flock's reaction to a plane at `focus`; only drawn creatures can notice it.
  react(f, dt, focus) {
    const dx = f.x - focus.x, dz = f.z - focus.z;
    const reach = FLOCK_RADIUS + FLOCK_SPREAD;
    const near = dx * dx + dz * dz < reach * reach;
    if (!near && !f.calm.level) return;
    let best = Infinity;
    const end = Math.min(f.first + f.size, this.mesh.count);
    if (near) {
      const sh = Math.sin(f.heading), ch = Math.cos(f.heading);
      for (let i = f.first; i < end; i++) {
        const side = this.slots[i * 3], back = this.slots[i * 3 + 2];
        const x = dx + ch * side + sh * back;
        const y = f.y + this.slots[i * 3 + 1] - focus.y;
        const z = dz - sh * side + ch * back;
        best = Math.min(best, x * x + y * y + z * z);
      }
    }
    const started = !f.calm.level;
    if (disturb(f.calm, dt, Math.sqrt(best), FLOCK_RADIUS) && started) {
      const d = Math.hypot(dx, dz);
      f.awayX = d ? dx / d : 1;
      f.awayZ = d ? dz / d : 0;
    }
  }

  update(dt, focus) {
    dt = Math.min(dt, 0.1);
    this.time += dt;
    this.uniforms.uTime.value = this.time;

    if (!this.placed) {
      this.px = focus.x; this.pz = focus.z;
      for (const f of this.flocks) this.place(f, focus, 250, SPAWN_MAX, 1.6);
      this.placed = true;
    }
    const mx = focus.x - this.px;
    const mz = focus.z - this.pz;
    const m2 = mx * mx + mz * mz;
    if (m2 > 1e-6) {
      const inv = 1 / Math.sqrt(m2);
      const k = Math.min(1, dt * 1.5);
      this.fx += (mx * inv - this.fx) * k;
      this.fz += (mz * inv - this.fz) * k;
    }
    this.px = focus.x; this.pz = focus.z;

    const pos = this._pos, scale = this._scale, quat = this._quat, euler = this._euler, matrix = this._matrix;
    const t = this.time;
    for (const f of this.flocks) {
      const dx = f.x - focus.x, dz = f.z - focus.z;
      if (dx * dx + dz * dz > RECYCLE_DIST * RECYCLE_DIST) this.place(f, focus, SPAWN_MIN, SPAWN_MAX, 1.1);

      f.turn = 0.12 * Math.sin(t * f.weave + f.phase);
      f.heading += f.turn * dt;
      f.bank += (f.turn * 3 - f.bank) * Math.min(1, dt * 1.5);
      f.x -= Math.sin(f.heading) * f.speed * dt;
      f.z -= Math.cos(f.heading) * f.speed * dt;
      f.y = f.baseAlt + Math.sin(t * 0.1 + f.phase) * 12;

      this.react(f, dt, focus);
      const sh = Math.sin(f.heading), ch = Math.cos(f.heading);
      for (let i = f.first; i < f.first + f.size; i++) {
        const w = t * 0.6 + this.wobble[i];
        const side = this.slots[i * 3] + Math.sin(w) * 1.5;
        const up = this.slots[i * 3 + 1] + Math.sin(w * 1.3 + 1) * 1.2;
        const back = this.slots[i * 3 + 2] + Math.sin(w * 0.8 + 2) * 1.5;
        // right = (cos h, 0, -sin h), behind = (sin h, 0, cos h)
        pos.set(f.x + ch * side + sh * back, f.y + up, f.z - sh * side + ch * back);
        euler.set(Math.sin(w * 1.3) * 0.05, f.heading + Math.sin(w) * 0.04, f.bank + Math.sin(w * 0.8) * 0.08, 'YXZ');
        if (f.calm.level && i < this.mesh.count) {
          const o = swirlOffset(this._offset, f.calm.level, f.calm.elapsed, this.wobble[i], f.awayX, f.awayZ);
          pos.x += o.x; pos.y += o.y; pos.z += o.z;
          euler.y += o.yaw;
          euler.z += o.roll;
        }
        quat.setFromEuler(euler);
        const s = this.scales[i];
        scale.set(s, s, s);
        matrix.compose(pos, quat, scale);
        this.mesh.setMatrixAt(i, matrix);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
