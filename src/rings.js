// Rings laid out ahead of the player: fly through the bright one; the dim ones show what comes next.
// The scene sets their look (golden rings, donuts...) through setStyle. A style may also carry a
// `route`: a fixed closed circuit of [x, y, z] points the rings sit on, each ring facing the local
// path direction (Deep Space lays its course out this way; other scenes keep the random layout).
import * as THREE from 'three';

const Z_AXIS = new THREE.Vector3(0, 0, 1); // the torus hole axis, before a ring is aimed
const MIN_FIRST_GAP = 50; // a route ring closer than this to the plane would be an instant hit

const RADIUS = 7;
const AHEAD = 3;
const CONFETTI = 70; // sprinkles per burst
const CONFETTI_LIFE = 1.4; // seconds
const SPRINKLES = [0xff4f86, 0xff8a3d, 0xffcc33, 0x5fcf6f, 0x4fb8ff, 0xb57bff, 0xfffaf6];

function sprinkleGeometry() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CONFETTI * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(CONFETTI * 3), 3));
  return geo;
}

export class Rings {
  // groundHeight(x, z): world height of the land there (-Infinity over water), so rings never sit inside a hill.
  // style: { geometry(), target, next, confetti, route? } from the scene (see scenes.js); the ring's radius is RADIUS.
  constructor(scene, style, groundHeight = () => -Infinity) {
    this.scene = scene;
    this.groundHeight = groundHeight;
    this.list = [];
    this.bursts = [];
    this.sprinkles = [];
    // One stand-in per material a ring ever shows. three.js deletes a shader program along with the last material
    // using it, so these keep every ring program alive between rings and through clear(). They are never added to
    // the scene, only handed to renderer.compile (see warmUp in main.js).
    this.prototypes = new THREE.Group();
    this.route = null;
    this.routeIndex = 0;
    this.last = new THREE.Vector3();
    this.lastHeading = 0;
    this.setStyle(style);
  }

  // Swaps the ring look; call reset() afterwards to lay out new rings, and compile the new prototypes.
  setStyle({ geometry, target, next, confetti, route }) {
    const old = this.prototypes.children.flatMap((o) => [o.geometry, o.material]);
    for (const resource of new Set(old)) resource.dispose(); // the three meshes share one geometry
    this.prototypes.clear();
    this.confetti = confetti;
    this.route = route && route.length > 1 ? route : null;
    this.routeIndex = 0;
    this.geo = geometry();
    this.target = new THREE.MeshLambertMaterial({ flatShading: true, ...target });
    this.next = new THREE.MeshLambertMaterial({ flatShading: true, ...next });
    this.fading = this.target.clone();
    this.fading.transparent = true;
    for (const material of [this.target, this.next, this.fading]) this.prototypes.add(new THREE.Mesh(this.geo, material));
    if (confetti) {
      this.sprinkle = new THREE.PointsMaterial({ size: 0.7, vertexColors: true, transparent: true, depthWrite: false });
      this.prototypes.add(new THREE.Points(sprinkleGeometry(), this.sprinkle));
    }
  }

  // Takes every ring, burst and sprinkle out of the scene (Zen Mode flies ring-free). reset()
  // shares this cleanup, so a route or random layout relaid afterwards is the same course as before.
  clear() {
    for (const r of this.list) this.scene.remove(r);
    for (const b of this.bursts) { this.scene.remove(b.mesh); b.mesh.material.dispose(); }
    for (const s of this.sprinkles) this.removeSprinkles(s);
    this.list = [];
    this.bursts = [];
    this.sprinkles = [];
  }

  reset(flight) {
    this.clear();
    this.last.set(flight.x, flight.y, flight.z);
    this.lastHeading = flight.heading;
    if (this.route) this.anchorRoute(flight);
    for (let i = 0; i < AHEAD; i++) this.spawn(i === 0 ? 110 : null);
  }

  // Anchors the circuit to the plane: the nearest route point comes first, so a reset far
  // from the initial start picks up the course where the plane is instead of at the beginning.
  anchorRoute(flight) {
    const n = this.route.length;
    const distSq = (i) => {
      const [x, y, z] = this.route[i];
      return (x - flight.x) ** 2 + (y - flight.y) ** 2 + (z - flight.z) ** 2;
    };
    let best = 0;
    for (let i = 1; i < n; i++) if (distSq(i) < distSq(best)) best = i;
    // Keep the first ring within reach: skip points the plane is already sitting on.
    for (let k = 0; k < n && distSq(best) < MIN_FIRST_GAP ** 2; k++) best = (best + 1) % n;
    this.routeIndex = best;
  }

  spawn(distance = null) {
    const ring = new THREE.Mesh(this.geo, this.next);
    if (this.route) {
      // Fixed circuit: the ring sits on the next route point, its plane across the local path.
      const i = this.routeIndex % this.route.length;
      const [x, y, z] = this.route[i];
      const [px, py, pz] = this.route[(i + 1) % this.route.length];
      this.routeIndex = i + 1;
      ring.position.set(x, y, z);
      const dx = px - x, dy = py - y, dz = pz - z;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      // The torus is symmetric about its axis, so only the aim matters, not the roll.
      ring.quaternion.setFromUnitVectors(Z_AXIS, { x: dx / len, y: dy / len, z: dz / len });
    } else {
      const heading = this.lastHeading + (distance ? 0 : (Math.random() - 0.5) * 1.6);
      const d = distance ?? 140 + Math.random() * 90;
      const x = this.last.x - Math.sin(heading) * d;
      const z = this.last.z - Math.cos(heading) * d;
      const y = Math.max(22, this.groundHeight(x, z) + 18, Math.min(190, this.last.y + (distance ? 0 : (Math.random() - 0.5) * 70)));
      ring.position.set(x, y, z);
      ring.rotation.y = heading;
      this.lastHeading = heading;
    }
    this.scene.add(ring);
    this.list.push(ring);
    this.last.copy(ring.position);
  }

  get current() { return this.list[0]; }

  // Returns how many rings the plane flew through this frame.
  update(planePosition, dt, t) {
    let collected = 0;
    const ring = this.current;
    if (ring && ring.position.distanceTo(planePosition) < RADIUS * 1.1) {
      this.list.shift();
      this.burst(ring);
      this.spawn();
      collected++;
    }
    this.list.forEach((r, i) => {
      r.material = i === 0 ? this.target : this.next;
      r.scale.setScalar(i === 0 ? 1 + 0.07 * Math.sin(t * 5) : 1);
    });
    this.bursts = this.bursts.filter((b) => {
      b.age += dt;
      const k = b.age / 0.5;
      b.mesh.scale.setScalar(1 + k * 1.6);
      b.mesh.material.opacity = Math.max(0, 1 - k);
      if (k < 1) return true;
      this.scene.remove(b.mesh);
      b.mesh.material.dispose();
      return false;
    });
    this.sprinkles = this.sprinkles.filter((s) => {
      s.age += dt;
      if (s.age >= CONFETTI_LIFE) { this.removeSprinkles(s); return false; }
      const p = s.points.geometry.attributes.position;
      for (let i = 0; i < CONFETTI; i++) {
        s.vel[i * 3 + 1] -= 9 * dt;
        p.array[i * 3] += s.vel[i * 3] * dt;
        p.array[i * 3 + 1] += s.vel[i * 3 + 1] * dt;
        p.array[i * 3 + 2] += s.vel[i * 3 + 2] * dt;
      }
      p.needsUpdate = true;
      s.points.material.opacity = 1 - (s.age / CONFETTI_LIFE) ** 2;
      return true;
    });
    return collected;
  }

  burst(ring) {
    ring.material = this.fading.clone(); // its own copy: each burst fades by itself
    this.bursts.push({ mesh: ring, age: 0 });
    if (this.confetti) this.spawnSprinkles(ring.position);
  }

  // A puff of coloured sprinkles thrown out from the ring, falling and fading.
  spawnSprinkles(at) {
    const geo = sprinkleGeometry();
    const pos = geo.attributes.position.array;
    const col = geo.attributes.color.array;
    const vel = new Float32Array(CONFETTI * 3);
    const c = new THREE.Color();
    for (let i = 0; i < CONFETTI; i++) {
      const a = Math.random() * Math.PI * 2, b = Math.acos(Math.random() * 2 - 1), speed = 8 + Math.random() * 12;
      vel[i * 3] = Math.sin(b) * Math.cos(a) * speed;
      vel[i * 3 + 1] = Math.cos(b) * speed + 4;
      vel[i * 3 + 2] = Math.sin(b) * Math.sin(a) * speed;
      pos[i * 3] = at.x; pos[i * 3 + 1] = at.y; pos[i * 3 + 2] = at.z;
      c.set(SPRINKLES[i % SPRINKLES.length]);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const points = new THREE.Points(geo, this.sprinkle.clone());
    points.frustumCulled = false;
    this.scene.add(points);
    this.sprinkles.push({ points, vel, age: 0 });
  }

  removeSprinkles(s) {
    this.scene.remove(s.points);
    s.points.geometry.dispose();
    s.points.material.dispose();
  }
}
