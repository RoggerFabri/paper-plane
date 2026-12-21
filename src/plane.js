// The folded paper plane and its trail: two wing-tip contrails (tinted per scene, white by default),
// or a rainbow ribbon.
import * as THREE from 'three';

const NOSE = [0, 0, -2.2];
const LEFT = [-1.6, 0.28, 1.3];
const RIGHT = [1.6, 0.28, 1.3];
const TAIL = [0, 0, 1.3];
const KEEL = [0, -0.5, 1.3];

// style: { faces: [left wing, right wing, keel] colours, emissive } from the scene.
export function createPlaneMesh(style) {
  const positions = [];
  for (const [a, b, c] of [[NOSE, LEFT, TAIL], [NOSE, TAIL, RIGHT], [NOSE, TAIL, KEEL]]) positions.push(...a, ...b, ...c);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(27), 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true }));
  mesh.scale.setScalar(1.3);
  paintPlane(mesh, style);
  return mesh;
}

export function paintPlane(mesh, { faces, emissive }) {
  const attr = mesh.geometry.attributes.color;
  const c = new THREE.Color();
  faces.forEach((hex, f) => {
    c.set(hex);
    for (let v = 0; v < 3; v++) attr.setXYZ(f * 3 + v, c.r, c.g, c.b);
  });
  attr.needsUpdate = true;
  mesh.material.emissive.set(emissive);
}

// kind: 'contrails' or 'rainbow'. Both have update(planeMesh), reset() and dispose().
export function createTrails(scene, kind, color = 0xffffff) {
  return kind === 'rainbow' ? new RainbowTrail(scene) : new Contrails(scene, 60, color);
}

class Contrails {
  constructor(scene, points = 60, color = 0xffffff) {
    this.scene = scene;
    this.points = points;
    this.tips = [new THREE.Vector3(...LEFT), new THREE.Vector3(...RIGHT)];
    this.lines = this.tips.map(() => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points * 3), 3));
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.55 }));
      line.frustumCulled = false;
      scene.add(line);
      return line;
    });
    this.primed = false;
    this.world = new THREE.Vector3();
  }

  update(mesh) {
    mesh.updateMatrixWorld();
    this.lines.forEach((line, i) => {
      const attr = line.geometry.attributes.position;
      const arr = attr.array;
      this.world.copy(this.tips[i]).applyMatrix4(mesh.matrixWorld);
      if (!this.primed) {
        for (let p = 0; p < this.points; p++) arr.set([this.world.x, this.world.y, this.world.z], p * 3);
      } else {
        arr.copyWithin(3, 0, (this.points - 1) * 3);
        arr[0] = this.world.x; arr[1] = this.world.y; arr[2] = this.world.z;
      }
      attr.needsUpdate = true;
    });
    this.primed = true;
  }

  reset() { this.primed = false; }

  dispose() {
    for (const line of this.lines) {
      this.scene.remove(line);
      line.geometry.dispose();
      line.material.dispose();
    }
  }
}

const RAINBOW = [0xff3b3b, 0xff9a2e, 0xffe23a, 0x4fd65a, 0x3aa0ff, 0x5b5bff, 0xb05bff];

// A ribbon between the wing tips, one strip per rainbow band, fading out along its length. Unlit, so it glows at night.
class RainbowTrail {
  constructor(scene, points = 80) {
    this.scene = scene;
    this.points = points;
    this.tips = [new THREE.Vector3(-1.5, 0.2, 1.3), new THREE.Vector3(1.5, 0.2, 1.3)];
    this.history = new Float32Array(points * 6); // per point: left xyz, right xyz; newest first
    const bands = RAINBOW.length;
    const verts = points * bands * 2;
    this.at = (p, b, side) => (b * points + p) * 2 + side;
    const colors = new Float32Array(verts * 4);
    const c = new THREE.Color();
    for (let b = 0; b < bands; b++) {
      c.set(RAINBOW[b]);
      for (let p = 0; p < points; p++) {
        const alpha = 0.85 * (1 - p / (points - 1)) ** 1.2;
        for (const side of [0, 1]) colors.set([c.r, c.g, c.b, alpha], this.at(p, b, side) * 4);
      }
    }
    const index = [];
    for (let b = 0; b < bands; b++) {
      for (let p = 0; p < points - 1; p++) {
        const a = this.at(p, b, 0), r = this.at(p, b, 1), a2 = this.at(p + 1, b, 0), r2 = this.at(p + 1, b, 1);
        index.push(a, r, a2, r, r2, a2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 4));
    geo.setIndex(index);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.primed = false;
    this.l = new THREE.Vector3();
    this.r = new THREE.Vector3();
  }

  update(mesh) {
    mesh.updateMatrixWorld();
    this.l.copy(this.tips[0]).applyMatrix4(mesh.matrixWorld);
    this.r.copy(this.tips[1]).applyMatrix4(mesh.matrixWorld);
    const h = this.history;
    const { l, r } = this;
    h[0] = l.x; h[1] = l.y; h[2] = l.z; h[3] = r.x; h[4] = r.y; h[5] = r.z;
    if (!this.primed) {
      for (let p = 1; p < this.points; p++) h.copyWithin(p * 6, 0, 6);
      this.primed = true;
    }
    const attr = this.mesh.geometry.attributes.position;
    const pos = attr.array;
    const bands = RAINBOW.length;
    for (let p = 0; p < this.points; p++) {
      const o = p * 6;
      for (let b = 0; b < bands; b++) {
        for (let side = 0; side < 2; side++) {
          const k = (b + side) / bands;
          const v = this.at(p, b, side) * 3;
          pos[v] = h[o] + (h[o + 3] - h[o]) * k;
          pos[v + 1] = h[o + 1] + (h[o + 4] - h[o + 1]) * k;
          pos[v + 2] = h[o + 2] + (h[o + 5] - h[o + 2]) * k;
        }
      }
    }
    attr.needsUpdate = true;
    // Shift the history one step back for the next frame; slot 0 is overwritten then.
    h.copyWithin(6, 0, (this.points - 1) * 6);
  }

  reset() { this.primed = false; }

  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
