// White, dark-tipped gulls circling fishing boats and coastal villages in a single draw.
// A flock the plane passes close to scatters and then rejoins its orbit (see creature-reaction.js).
import * as THREE from 'three';
import { GULL_RADIUS, createDisturbance, disturb, scatterOffset } from './creature-reaction.js';

const FLOCK_SIZE = 3;

// A slim white gull facing -Z with two-piece wings whose outer halves are dark, half span 1.
function gullGeometry() {
  const pos = [];
  const col = [];
  const W = [0.96, 0.95, 0.91], D = [0.14, 0.15, 0.18], O = [0.95, 0.62, 0.22];
  const tri = (a, b, c, rgb) => { pos.push(...a, ...b, ...c); col.push(...rgb, ...rgb, ...rgb); };

  const nose = [0, 0.02, -0.5], tail = [0, 0, 0.55], top = [0, 0.1, -0.05], bottom = [0, -0.08, -0.05];
  const left = [-0.08, 0, -0.05], right = [0.08, 0, -0.05];
  tri(nose, top, right, W); tri(nose, right, bottom, W);
  tri(nose, bottom, left, W); tri(nose, left, top, W);
  tri(tail, right, top, W); tri(tail, bottom, right, W);
  tri(tail, left, bottom, W); tri(tail, top, left, W);
  tri(nose, [-0.035, 0.02, -0.4], [0, 0.01, -0.66], O);
  tri(nose, [0, 0.01, -0.66], [0.035, 0.02, -0.4], O);
  tri([0, 0, 0.45], [-0.17, 0.01, 0.84], [0.17, 0.01, 0.84], W);

  for (const s of [-1, 1]) {
    const shoulder = [s * 0.07, 0, -0.16], midA = [s * 0.55, 0.02, -0.12], midB = [s * 0.55, 0.02, 0.1];
    const tipA = [s * 1.0, 0.0, -0.03], tipB = [s * 0.94, 0.0, 0.13];
    tri(shoulder, midA, midB, W);
    tri(shoulder, midB, [s * 0.07, 0, 0.12], W);
    tri(midA, tipA, tipB, D);
    tri(midA, tipB, midB, D);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

export class Gulls {
  constructor(scene, boats, land) {
    this.scene = scene;
    this.land = land;
    this.fishing = boats.items.filter(b => !b.isSailboat);
    this.time = { value: 0 };
    this.bird = new THREE.Object3D();
    this.flockSize = FLOCK_SIZE;
    // At most two small islands per tile. Submit only the active flocks.
    const count = FLOCK_SIZE * (this.fishing.length + 2 * (2 * land.radius + 1) ** 2);
    const geo = gullGeometry();
    // The wing beat is phased by altitude; aLift takes a scatter's climb back out so the beat doesn't stutter.
    this.lift = new THREE.InstancedBufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aLift', this.lift);
    this.lifted = false;
    // Only flocks that are reacting, keyed by boat or by the island orbit's seed so a tile rebuild keeps them.
    this.disturbed = new Map();
    this.idle = new Float32Array(FLOCK_SIZE * 3);
    this.offset = { x: 0, y: 0, z: 0, heading: 0, weight: 0 };
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.time;
      shader.vertexShader = `uniform float uTime;\nattribute float aLift;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>', `#include <begin_vertex>
          float phase = (instanceMatrix[3].y - aLift) * 1.7;
          float wingSpan = max(abs(position.x) - 0.1, 0.0);
          float flapping = smoothstep(-0.55, -0.2, sin(uTime * 0.4 + phase * 0.37));
          float wingAngle = 0.1 + flapping * sin(uTime * 3.8 + phase) * 0.6;
          transformed.y += (wingSpan * 0.5 + wingSpan * wingSpan * 0.7) * wingAngle;`);
    };
    material.customProgramCacheKey = () => 'gulls';

    this.mesh = new THREE.InstancedMesh(geo, material, count);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
  }

  // Thins every flock rather than capping the total, which would empty the islands on one side of the player.
  setDensity(density) {
    this.flockSize = Math.round(FLOCK_SIZE * density);
  }

  circle(anchor, radius, altitude, phase, key, dt, focus) {
    const { bird, mesh, idle, flockSize } = this;
    const direction = phase < 0 ? -1 : 1;
    const angle = phase + direction * this.time.value * Math.min(0.58, 14 / radius);
    let nearest = 0, best = Infinity;
    for (let i = 0; i < flockSize; i++) {
      const a = angle + i * 2.2;
      const r = radius * (0.9 + 0.1 * i);
      const x = anchor.x + Math.sin(a) * r, y = altitude + 2 * i + Math.sin(a * 2), z = anchor.z + Math.cos(a) * r;
      idle[i * 3] = x; idle[i * 3 + 1] = y; idle[i * 3 + 2] = z;
      const d2 = (x - focus.x) ** 2 + (y - focus.y) ** 2 + (z - focus.z) ** 2;
      if (d2 < best) { best = d2; nearest = i; }
    }

    let calm = this.disturbed.size ? this.disturbed.get(key) : undefined;
    if (calm || best < GULL_RADIUS * GULL_RADIUS) {
      const started = !calm;
      calm ??= { ...createDisturbance(), awayX: 1, awayZ: 0, turns: new Float32Array(FLOCK_SIZE) };
      if (!disturb(calm, dt, Math.sqrt(best), GULL_RADIUS)) {
        this.disturbed.delete(key);
        calm = undefined;
      } else if (started) {
        const dx = idle[nearest * 3] - focus.x, dz = idle[nearest * 3 + 2] - focus.z;
        const d = Math.hypot(dx, dz);
        if (d) { calm.awayX = dx / d; calm.awayZ = dz / d; }
        // Fix which way round each gull turns now: re-deriving it every frame would flip it mid-turn.
        for (let i = 0; i < flockSize; i++) {
          const { heading } = scatterOffset(this.offset, 0, 0, phase + i * 7, calm.awayX, calm.awayZ);
          const turn = heading - (angle + i * 2.2 - direction * Math.PI / 2);
          calm.turns[i] = Math.atan2(Math.sin(turn), Math.cos(turn));
        }
        this.disturbed.set(key, calm);
      }
    }

    for (let i = 0; i < flockSize; i++) {
      bird.position.set(idle[i * 3], idle[i * 3 + 1], idle[i * 3 + 2]);
      let yaw = angle + i * 2.2 - direction * Math.PI / 2;
      let bank = direction * 0.35;
      if (calm) {
        const o = scatterOffset(this.offset, calm.level, calm.elapsed, phase + i * 7, calm.awayX, calm.awayZ);
        bird.position.x += o.x; bird.position.y += o.y; bird.position.z += o.z;
        yaw += calm.turns[i] * o.weight;
        bank *= 1 - o.weight;
        this.lift.array[mesh.count] = o.y;
        this.lifted = true;
      }
      bird.rotation.set(0, yaw, bank, 'YXZ');
      bird.scale.setScalar(2.4 - 0.2 * i);
      bird.updateMatrix();
      mesh.setMatrixAt(mesh.count++, bird.matrix);
    }
  }

  // focus: the plane's position.
  update(dt, focus) {
    this.time.value += dt;
    this.mesh.count = 0;
    // Clear last frame's climbs (instances can change slots), and upload once more so they are gone on the GPU.
    const wasLifted = this.lifted;
    if (wasLifted) this.lift.array.fill(0);
    this.lifted = false;
    const step = Math.min(dt, 0.1);
    for (const b of this.fishing) this.circle(b, 16, 20, b.phase - 5, b, step, focus);
    // Seed orbits from world positions, not tile order: incoming islands get
    // flocks immediately and continuing ones don't jump when the grid scrolls.
    for (const { variant, position, scale } of this.land.items) {
      if (variant < 4) continue; // wild islands and farms
      const seed = position.x * 0.13 + position.z * 0.17;
      this.circle(position, scale.x * 0.86, 45 + scale.y * 0.4, seed, seed, step, focus);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (wasLifted || this.lifted) this.lift.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}