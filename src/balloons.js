// A dozen candy hot-air balloons drifting across the sky: a striped envelope over a cupcake basket, three colour
// variants with one InstancedMesh each (~300 triangles a balloon). They drift with the wind, bob gently, turn slowly,
// and are moved to a new spot around the player, inside the haze, once they fall too far away.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { part } from './geometry.js';

const PER_VARIANT = 4;
const STRIPES = [[0xff7fb5, 0xfffaf6], [0x8fd0ff, 0xfffaf6], [0xffd36b, 0xff8fbf]];
const RECYCLE = 1400;
const SPAWN_MIN = 700;
const SPAWN_MAX = 1200;
const WIND = new THREE.Vector3(1, 0, 0.35).normalize();
const DRIFT = 4; // world units per second
const SCALE = 1.6;

// A thin cylinder from a to b (arrays [x, y, z]).
function rope(a, b) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
  const dir = to.clone().sub(from);
  const g = new THREE.CylinderGeometry(0.08, 0.08, dir.length(), 3, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return g;
}

function balloonGeometry([a, b]) {
  const parts = [];
  const slices = 12;
  for (let i = 0; i < slices; i++) {
    const g = new THREE.SphereGeometry(7, 1, 8, (i / slices) * Math.PI * 2, (Math.PI * 2) / slices);
    g.scale(1, 1.2, 1);
    g.translate(0, 14, 0);
    parts.push(part(g, i % 2 ? b : a));
  }
  const cup = new THREE.CylinderGeometry(1.8, 1.3, 2.2, 8);
  cup.translate(0, 1.1, 0);
  const frosting = new THREE.SphereGeometry(1.9, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  frosting.translate(0, 2.2, 0);
  const cherry = new THREE.IcosahedronGeometry(0.5, 0);
  cherry.translate(0, 4.2, 0);
  parts.push(part(cup, 0xff9cc4), part(frosting, 0xfffaf6), part(cherry, 0xe8384f));
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    parts.push(part(rope([sx * 1.3, 2.4, sz * 1.3], [sx * 2.5, 6.4, sz * 2.5]), 0xfff6ee));
  }
  return mergeGeometries(parts);
}

export class Balloons {
  constructor(scene) {
    this.scene = scene;
    this.material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this.meshes = STRIPES.map((stripes) => {
      const m = new THREE.InstancedMesh(balloonGeometry(stripes), this.material, PER_VARIANT);
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(m);
      return m;
    });
    this.items = [];
    for (const mesh of this.meshes) {
      for (let i = 0; i < PER_VARIANT; i++) {
        this.items.push({ mesh, i, x: 0, z: 0, base: 0, phase: Math.random() * 10, angle: Math.random() * Math.PI * 2, spin: (Math.random() - 0.5) * 0.2 });
      }
    }
    this.placed = false;
    this.time = 0;
    this._pos = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
    this._scale = new THREE.Vector3(SCALE, SCALE, SCALE);
    this._matrix = new THREE.Matrix4();
    this._up = new THREE.Vector3(0, 1, 0);
  }

  // Draws the first `density` share of each colour's balloons.
  setDensity(density) {
    for (const m of this.meshes) m.count = Math.floor(PER_VARIANT * density);
  }

  place(b, focus, min, max) {
    const a = Math.random() * Math.PI * 2;
    const d = min + Math.random() * (max - min);
    b.x = focus.x + Math.cos(a) * d;
    b.z = focus.z + Math.sin(a) * d;
    b.base = 110 + Math.random() * 110;
  }

  update(dt, focus) {
    dt = Math.min(dt, 0.1);
    this.time += dt;
    if (!this.placed) {
      for (const b of this.items) this.place(b, focus, 150, SPAWN_MAX);
      this.placed = true;
    }
    for (const b of this.items) {
      const dx = b.x - focus.x, dz = b.z - focus.z;
      if (dx * dx + dz * dz > RECYCLE * RECYCLE) this.place(b, focus, SPAWN_MIN, SPAWN_MAX);
      b.x += WIND.x * DRIFT * dt;
      b.z += WIND.z * DRIFT * dt;
      b.angle += b.spin * dt;
      this._pos.set(b.x, b.base + Math.sin(this.time * 0.3 + b.phase) * 6, b.z);
      this._quat.setFromAxisAngle(this._up, b.angle);
      this._matrix.compose(this._pos, this._quat, this._scale);
      b.mesh.setMatrixAt(b.i, this._matrix);
    }
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const m of this.meshes) {
      this.scene.remove(m);
      m.geometry.dispose();
      m.dispose();
    }
    this.material.dispose();
  }
}
