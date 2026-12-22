// Deep Space: one hand-authored neighbourhood, no procedural tiles. Two halves:
//
//   backdrop — a THREE.Group the caller pins to the camera position every frame
//     (translation only, never rotated): sky dome, Milky Way and star points, and
//     the Solar System as recognisable landmarks — Sun, Mercury, Venus, Earth (staged
//     just beside/behind the flyable Moon), rust Mars inside the belt, big banded
//     Jupiter beyond it, warm ringed Saturn, and far pale-teal Uranus and deep-blue
//     Neptune that only banked turns reveal. Distances are artistically compressed;
//     everything is art at 1.6k-2.4k units, inside the 2600 camera far, and none of
//     it collides.
//   local bodies — fixed world coordinates under `root`: the cratered moon, a loose
//     curving asteroid belt (one InstancedMesh, slow tumble that never changes the
//     collision radius) and a single static satellite. `bodies` lists exactly the
//     moon and the belt rocks, each with the true max mesh extent; the satellite,
//     giant and crescent are deliberately absent so nothing nudges them.
//
// `root` owns every geometry and material created here (adding them under the
// world's root lets its dispose traverse free them). All shading is baked into
// vertex colours against one shared light direction, so the look is flat, lit
// from the same side everywhere, and needs no scene lights or fog (the space
// world sets fog to null; every material here also sets fog:false).
//
// SPACE_ROUTE is the optional ring route: a wide closed loop (the last point
// connects back to the first) that crosses the belt through a channel carved by
// construction and curls around the moon. Ring spots (the points themselves) keep
// 22+ units off every body surface (ring radius 7 plus 15) and every leg 15+.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './geometry.js';

// ---------------------------------------------------------------- route and placements

// Closed loop: fly the points in order, then wrap the last back to the first.
export const SPACE_ROUTE = [
  [5, 64, -115], [45, 78, -310], [100, 103, -530], [200, 122, -760],
  [245, 130, -970], [105, 123, -1110], [-175, 108, -1110], [-340, 105, -865],
  [-342, 99, -610], [-275, 81, -330], [-130, 70, -150],
];

const MOON = { x: -185, y: 115, z: -640, radius: 78 };
// Earth as the Moon's local companion: the pair is the centre of the neighbourhood, so
// the family reads from spawn and from the route's moon loop. Clear of every route leg
// (tests/deep-space.test.js pins the clearance) and of the belt; collidable, so the plane
// is nudged off it gently like every other body.
export const EARTH = { x: 86, y: 315, z: -930, radius: 185 };
const SAT = { x: 170, y: 188, z: -505 };
const SKY_RADIUS = 2420;
const STAR_RADIUS = 2300;
const CHANNEL = 26; // extra gap kept around the route where the belt crosses it

// The one key light for the neighbourhood: from the right, slightly above and
// toward the camera, baked per face so side lighting never changes with the view.
const LIGHT = new THREE.Vector3(0.78, 0.32, 0.54).normalize();

// Milky Way plane: the band runs from high left to low right across the front sky.
const bandA = new THREE.Vector3(-0.62, 0.55, -0.56).normalize();
const bandB = new THREE.Vector3(0.75, -0.5, -0.44).normalize();
const POLE = new THREE.Vector3().crossVectors(bandA, bandB).normalize();
const BAND_U = bandA.clone();
const BAND_V = new THREE.Vector3().crossVectors(POLE, BAND_U).normalize();
const CORE = bandA.clone().add(bandB).normalize();

// Belt spine: a loose arc sweeping from near-left across to the far right, the
// route cuts through it and the rejection below carves the channel.
const BELT_SPINE = [
  new THREE.Vector3(-240, 92, -270),
  new THREE.Vector3(-60, 118, -520),
  new THREE.Vector3(240, 84, -700),
  new THREE.Vector3(430, 128, -980),
];

// ---------------------------------------------------------------- small helpers

const LEGS = [];
for (let i = 0; i < SPACE_ROUTE.length; i++) {
  const a = SPACE_ROUTE[i];
  const b = SPACE_ROUTE[(i + 1) % SPACE_ROUTE.length];
  LEGS.push({ ax: a[0], ay: a[1], az: a[2], bx: b[0], by: b[1], bz: b[2] });
}

// Distance from a point to a route leg (the closed loop includes the wrap leg).
function routeClearance(x, y, z) {
  let best = Infinity;
  for (const l of LEGS) {
    const dx = l.bx - l.ax, dy = l.by - l.ay, dz = l.bz - l.az;
    const lx = x - l.ax, ly = y - l.ay, lz = z - l.az;
    const len2 = dx * dx + dy * dy + dz * dz;
    let t = len2 ? (lx * dx + ly * dy + lz * dz) / len2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = lx - dx * t, py = ly - dy * t, pz = lz - dz * t;
    const d = Math.sqrt(px * px + py * py + pz * pz);
    if (d < best) best = d;
  }
  return best;
}

const dist = (a, x, y, z) => Math.hypot(a.x - x, a.y - y, a.z - z);

// Stable per-face noise in [0, 1) from the face centroid, for tonal variation.
const faceNoise = (x, y, z) => {
  const v = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return v - Math.floor(v);
};

// Turns a geometry into flat facets: one colour per face from fn(centroid, normal,
// out), then a flat shade of `light` with an `ambient` floor baked in. Returns the
// geometry with position/normal/color only, ready for a MeshBasicMaterial.
function faceted(geo, fn, { ambient = 0.4, light = LIGHT } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const centroid = new THREE.Vector3(), normal = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), col = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    centroid.copy(a).add(b).add(c).multiplyScalar(1 / 3);
    normal.crossVectors(e1.copy(b).sub(a), e2.copy(c).sub(a)).normalize();
    fn(centroid, normal, col);
    const shade = ambient + (1 - ambient) * Math.max(0, normal.dot(light));
    const r = col.r * shade, g2 = col.g * shade, b2 = col.b * shade;
    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = r; colors[(i + k) * 3 + 1] = g2; colors[(i + k) * 3 + 2] = b2;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

// Largest vertex distance from the geometry's centre: the true mesh extent.
function maxExtent(geo) {
  const p = geo.attributes.position;
  let m = 0;
  for (let i = 0; i < p.count; i++) m = Math.max(m, Math.hypot(p.getX(i), p.getY(i), p.getZ(i)));
  return m;
}

const basic = (extra) => new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, ...extra });

// ---------------------------------------------------------------- backdrop: sky, stars, planets

function skyDome() {
  const geo = new THREE.SphereGeometry(SKY_RADIUS, 28, 14);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const dir = new THREE.Vector3();
  const zenith = new THREE.Color(0x050a1e), edge = new THREE.Color(0x0c1434);
  const glow = new THREE.Color(0x2c3763), coreCol = new THREE.Color(0x514a70);
  const col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    dir.fromBufferAttribute(pos, i).divideScalar(SKY_RADIUS);
    col.copy(edge).lerp(zenith, Math.pow(Math.abs(dir.y), 0.7));
    // Faint widening haze along the Milky Way plane, a touch warmer at the core.
    const q = Math.abs(dir.dot(POLE));
    const band = Math.exp(-(q * q) / (2 * 0.13 * 0.13));
    const core = Math.pow(Math.max(0, dir.dot(CORE)), 8);
    col.r += glow.r * band * 0.5 + coreCol.r * core * 0.35;
    col.g += glow.g * band * 0.5 + coreCol.g * core * 0.35;
    col.b += glow.b * band * 0.55 + coreCol.b * core * 0.35;
    colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false,
  }));
  mesh.renderOrder = -3;
  mesh.frustumCulled = false;
  return mesh;
}

// One batched point cloud: sparse dim field stars plus the dense, subdued band.
function starField(rand) {
  const FIELD = 520, BAND = 980;
  const total = FIELD + BAND;
  const pos = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  const dir = new THREE.Vector3();
  const put = (i, brightness, warm) => {
    pos[i * 3] = dir.x * STAR_RADIUS; pos[i * 3 + 1] = dir.y * STAR_RADIUS; pos[i * 3 + 2] = dir.z * STAR_RADIUS;
    col[i * 3] = (0.62 + 0.3 * warm) * brightness;
    col[i * 3 + 1] = (0.68 + 0.2 * warm) * brightness;
    col[i * 3 + 2] = (0.82 - 0.18 * warm) * brightness;
  };
  let i = 0;
  for (; i < FIELD; i++) {
    // Uniform on the sphere; a few brighter cool pinpricks keep the field from reading flat.
    const z = rand() * 2 - 1, a = rand() * Math.PI * 2, r = Math.sqrt(1 - z * z);
    dir.set(r * Math.cos(a), z, r * Math.sin(a));
    const bright = i % 44 === 0 ? 0.75 + rand() * 0.2 : 0.16 + rand() * 0.26;
    put(i, bright, rand() * 0.4);
  }
  for (; i < total; i++) {
    // Along the band, gaussian-thick, denser and warmer toward the core; accept-reject
    // keeps the pinprick density peaked without clumping into obvious clusters.
    let warm = 0;
    for (let tries = 0; tries < 6; tries++) {
      const a = rand() * Math.PI * 2;
      const spread = rand() < 0.25 ? 0.22 : 0.075;
      const g = (rand() + rand() + rand() - 1.5) * 1.7;
      dir.copy(BAND_U).multiplyScalar(Math.cos(a)).addScaledVector(BAND_V, Math.sin(a)).addScaledVector(POLE, g * spread).normalize();
      warm = Math.max(0, dir.dot(CORE));
      if (rand() < 0.2 + 0.8 * Math.pow(warm, 1.3)) break;
    }
    put(i, (0.2 + rand() * 0.3) * (0.55 + 0.45 * warm), warm * 0.85);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 1.9, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  }));
  points.renderOrder = -2;
  points.frustumCulled = false;
  return points;
}

// Compressed artistic distances: azimuth/elevation in degrees and units along the
// line of sight, spread over a broad arc with varied elevations so the system reads
// as a family rather than a row of equal dots. All landmarks are backdrop art; none
// is collidable. Earth doubles as the Moon's companion, staged further away and off
// to its left so the intro framing never hides one behind the other.
const polar = (azDeg, elDeg, d) => {
  const az = (azDeg * Math.PI) / 180, el = (elDeg * Math.PI) / 180;
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).multiplyScalar(d);
};

const LANDMARKS = {
  sun: polar(18, 6, 1900),
  mercury: polar(13, 2, 1750),
  venus: polar(24, 10, 1850),
  mars: polar(8, -6, 1600), // inner side of the belt arc
  jupiter: polar(38, 8, 2150), // beyond the belt
  // Low and wide enough that the full ring clears the 16:9 chase-camera top edge,
  // yet still 12°+ off Jupiter's disc so the two never merge on screen.
  saturn: polar(50, 12, 2250),
  uranus: polar(-60, 14, 2300), // bank left to find it
  neptune: polar(80, -8, 2350), // bank right to find it
};

// Quiet name reveals (landmark-reveal.js, driven by main.js): backdrop bodies keep their
// offset — their direction is constant because the backdrop group is pinned to the camera
// (translation only, never rotated); the Moon and the satellite are world-local and carry
// positions instead.
export const SPACE_LANDMARKS = [
  ...Object.entries(LANDMARKS).map(([key, offset]) => ({
    name: key[0].toUpperCase() + key.slice(1),
    kind: 'view',
    dir: [offset.x, offset.y, offset.z],
    offset: [offset.x, offset.y, offset.z],
  })),
  { name: 'Earth', kind: 'near', pos: [EARTH.x, EARTH.y, EARTH.z], dist: 480 },
  { name: 'Moon', kind: 'near', pos: [MOON.x, MOON.y, MOON.z], dist: 320 },
  { name: 'Satellite', kind: 'view', pos: [SAT.x, SAT.y, SAT.z] },
];

function landmark(name, pos, radius, detail, fn, opts) {
  const mesh = new THREE.Mesh(faceted(new THREE.IcosahedronGeometry(radius, detail), fn, opts), basic());
  mesh.name = name;
  mesh.position.copy(pos);
  return mesh;
}

// Flat tonal variation around one hex, spread as a ± fraction.
const tinted = (hex, spread = 0.1) => (c, n, out) => {
  out.setHex(hex).multiplyScalar(1 - spread / 2 + faceNoise(c.x, c.y, c.z) * spread);
};

// Latitude bands with a little per-face noise.
const banded = (colors, r) => (c, n, out) => {
  const f = THREE.MathUtils.clamp((c.y / r + 1) * 0.5, 0, 0.999) * (colors.length - 1);
  out.setHex(colors[Math.floor(f)]);
  out.multiplyScalar(0.94 + faceNoise(c.x, c.y, c.z) * 0.12);
};

// Earth: ocean, smooth sine-field continents (white noise would speckle instead of
// patching), polar caps. `patternScale` shrinks the continent pattern so a bigger
// sphere (the local companion) keeps the backdrop Earth's continent-to-radius ratio.
function earthFace(r, patternScale = 1) {
  const ocean = new THREE.Color(0x2f5fa8), land = new THREE.Color(0x4d7c4a), ice = new THREE.Color(0xe6edf2);
  return (c, n, out) => {
    out.copy(ocean);
    const cont = Math.sin(c.x * patternScale * 0.1 + 1.7) + Math.sin(c.y * patternScale * 0.13 + 4.2)
      + Math.sin(c.z * patternScale * 0.11 + 2.6) + Math.sin((c.x + c.y - c.z) * patternScale * 0.07);
    if (cont > 1.1) out.lerp(land, 0.85);
    if (Math.abs(c.y) > r * 0.8) out.lerp(ice, 0.8);
    out.multiplyScalar(0.96 + faceNoise(c.x * patternScale, c.y * patternScale, c.z * patternScale) * 0.08);
  };
}

function marsFace(r) {
  const ice = new THREE.Color(0xe8e0d8);
  const bands = [0xb05a34, 0x9c4f2e, 0xc06a3e];
  return (c, n, out) => {
    const f = THREE.MathUtils.clamp((c.y / r + 1) * 0.5, 0, 0.999) * 2;
    out.setHex(bands[Math.floor(f)]);
    if (faceNoise(c.x * 0.05, c.y * 0.05, c.z * 0.05) > 0.62) out.multiplyScalar(0.78);
    if (Math.abs(c.y) > r * 0.86) out.copy(ice);
    out.multiplyScalar(0.95 + faceNoise(c.x, c.y, c.z) * 0.1);
  };
}

// One colour per latitude row, pole to pole: cream and rust bands that read as
// continuous stripes on the row sphere instead of an icosahedron patchwork.
const JUP_BANDS = [
  0x8a5e38, 0xc8a878, 0xe0c8a0, 0x9a6e42, 0xd8bc90, 0xe8d4ae, 0xb08850,
  0xd8bc90, 0x9a6e42, 0xe0c8a0, 0xc8a878, 0x8a5e38, 0x9a6e42,
];

function jupiter() {
  // Latitude-row sphere (22×13): fine enough that the bands and spot read as shapes.
  // The muted Great Red Spot sits a little south of the equator, facing the opening.
  const spot = LANDMARKS.jupiter.clone().negate().normalize();
  spot.y -= 0.22;
  spot.normalize();
  const dir = new THREE.Vector3();
  const spotCol = new THREE.Color(0xa8503c);
  const mesh = new THREE.Mesh(faceted(new THREE.SphereGeometry(150, 22, 13), (c, n, out) => {
    const f = THREE.MathUtils.clamp((c.y / 150 + 1) * 0.5, 0, 0.999) * (JUP_BANDS.length - 1);
    out.setHex(JUP_BANDS[Math.floor(f)]).multiplyScalar(0.95 + faceNoise(c.x, c.y, c.z) * 0.1);
    dir.copy(c).normalize();
    const q = Math.acos(THREE.MathUtils.clamp(dir.dot(spot), -1, 1)) / 0.26;
    if (q < 1) out.lerp(spotCol, (1 - q) * 0.5);
  }, { ambient: 0.38 }), basic());
  mesh.name = 'jupiter';
  mesh.position.copy(LANDMARKS.jupiter);
  return mesh;
}

function saturn() {
  const group = new THREE.Group();
  group.name = 'saturn';
  group.position.copy(LANDMARKS.saturn);
  group.rotation.set(0.18, 0, -0.4); // the tilt reads against the sky
  const body = landmark('saturn-body', new THREE.Vector3(), 105, 1,
    banded([0xc4a870, 0xd8c08a, 0xe8d4a4, 0xcbb078], 105), { ambient: 0.4 });
  group.add(body);
  // Radial bands as separate non-overlapping annuli of uniform colour, merged into
  // one mesh: per-triangle classification over shared segments stippled at 720p.
  const bands = [
    [140, 166, 0xb09a6a],
    [166, 194, 0xd8c08a],
    [194, 202, 0x5a4a30], // the division
    [202, 224, 0xc0a878],
  ];
  const rings = new THREE.Mesh(mergeGeometries(bands.map(([r0, r1, hex]) =>
    faceted(new THREE.RingGeometry(r0, r1, 48, 1), (c, n, out) => out.setHex(hex), { ambient: 0.6 }))),
  basic({ side: THREE.DoubleSide }));
  rings.rotation.x = -Math.PI / 2;
  group.add(rings);
  return group;
}

// A warm self-lit disc with a faint additive halo sphere — no billboarding, reads
// from any angle.
function sun() {
  const disc = landmark('sun', LANDMARKS.sun, 85, 1, tinted(0xf7e3b0, 0.1), { ambient: 1 });
  const halo = new THREE.Mesh(new THREE.IcosahedronGeometry(150, 1), new THREE.MeshBasicMaterial({
    color: 0x2e2212, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false,
  }));
  halo.name = 'sun-halo';
  halo.position.copy(LANDMARKS.sun);
  return [disc, halo];
}

function solarSystem() {
  return [
    landmark('mercury', LANDMARKS.mercury, 16, 0, tinted(0x8d8d92, 0.18), { ambient: 0.45 }),
    landmark('venus', LANDMARKS.venus, 24, 1, banded([0xe8dcc0, 0xd9c08a, 0xefe6cc], 24), { ambient: 0.42 }),
    landmark('mars', LANDMARKS.mars, 28, 1, marsFace(28), { ambient: 0.4 }),
    jupiter(),
    saturn(),
    landmark('uranus', LANDMARKS.uranus, 60, 1, banded([0x93cfcd, 0xa8dede, 0x9bd5d3], 60), { ambient: 0.45 }),
    landmark('neptune', LANDMARKS.neptune, 58, 1, banded([0x2e4690, 0x3d5cb0, 0x35509e], 58), { ambient: 0.4 }),
    ...sun(),
  ];
}

// ---------------------------------------------------------------- local: moon, belt, satellite

const MARIA = [
  new THREE.Vector3(-0.4, 0.5, 0.75).normalize(),
  new THREE.Vector3(0.6, -0.2, 0.75).normalize(),
  new THREE.Vector3(0.1, 0.75, -0.6).normalize(),
];

// Four large feature craters face the spawn (+Z) and the fly-around side (-X, and
// 45° between), so the close pass always reads as cratered; scattered ones fill the rest.
function moonCraters(rand) {
  const dir = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
  const craters = [
    { dir: dir(0.15, 0.35, 0.92), ar: 0.34, depth: 9, rim: 0.42 },
    { dir: dir(-0.55, 0.05, 0.83), ar: 0.3, depth: 8.5, rim: 0.42 },
    { dir: dir(-0.9, 0.25, 0.35), ar: 0.32, depth: 8, rim: 0.42 },
    { dir: dir(0.55, -0.28, 0.78), ar: 0.24, depth: 7, rim: 0.4 },
  ];
  for (let i = 0; i < 14; i++) {
    const z = rand() * 2 - 1, a = rand() * Math.PI * 2, r = Math.sqrt(1 - z * z);
    craters.push({
      dir: new THREE.Vector3(r * Math.cos(a), z, r * Math.sin(a)),
      ar: 0.1 + rand() * 0.14, depth: 3.5 + rand() * 3.5, rim: 0.35,
    });
  }
  return craters;
}

// Digs bowl craters with a soft rim into the (non-indexed) sphere; each unique
// vertex position moves once, so faces stay closed. Net shape stays within ~radius + 6.
function craterize(geo, craters) {
  const p = geo.attributes.position;
  const scales = new Map();
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`;
    let s = scales.get(key);
    if (s === undefined) {
      v.fromBufferAttribute(p, i);
      const len = v.length();
      let delta = 0;
      for (const cr of craters) {
        const q = Math.acos(THREE.MathUtils.clamp(v.dot(cr.dir) / len, -1, 1)) / cr.ar;
        if (q < 1) delta -= cr.depth * (1 - q * q);
        else if (q < 1.35) delta += cr.depth * cr.rim * Math.sin((Math.PI * (q - 1)) / 0.35);
      }
      s = (len + delta) / len;
      scales.set(key, s);
    }
    p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s);
  }
  return geo;
}

function moon(rand) {
  const craters = moonCraters(rand);
  const geo = craterize(new THREE.IcosahedronGeometry(MOON.radius, 3), craters);
  const dir = new THREE.Vector3();
  const mariaCol = new THREE.Color(0x97a0ac);
  const floorCol = new THREE.Color(0x848d99);
  const rimCol = new THREE.Color(0xeceef2);
  const mesh = new THREE.Mesh(faceted(geo, (c, n, out) => {
    out.setHex(0xd4d7db).multiplyScalar(0.95 + faceNoise(c.x, c.y, c.z) * 0.1);
    dir.copy(c).normalize();
    for (const m of MARIA) {
      const k = Math.max(0, 1 - Math.acos(THREE.MathUtils.clamp(dir.dot(m), -1, 1)) / 0.5);
      if (k > 0) out.lerp(mariaCol, k * k * 0.8);
    }
    // Crater floors read darker and rims brighter, so the bowls survive grazing light.
    for (const cr of craters) {
      const q = Math.acos(THREE.MathUtils.clamp(dir.dot(cr.dir), -1, 1)) / cr.ar;
      if (q < 1) out.lerp(floorCol, (1 - q) * 0.75);
      else if (q < 1.35) out.lerp(rimCol, Math.max(0, 1 - Math.abs(q - 1.17) / 0.18) * 0.45);
    }
  }, { ambient: 0.42 }), basic());
  mesh.position.set(MOON.x, MOON.y, MOON.z);
  return mesh;
}

// The Moon's companion: same face shading as the backdrop Earth used to wear, on a
// world-local sphere the pair can share one screen.
function earthCompanion() {
  const mesh = landmark('earth', new THREE.Vector3(EARTH.x, EARTH.y, EARTH.z), EARTH.radius, 2,
    earthFace(EARTH.radius, 55 / EARTH.radius), { ambient: 0.42 });
  return mesh;
}

// One jittered rock, instanced; uniform scales only, so tumbling never changes the
// extent a body's collision radius is measured from.
function belt(rand) {
  const geo = new THREE.IcosahedronGeometry(1, 0);
  // Radial lumps only: keep the rock near-equiaxial so rotation is extent-safe.
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  const lump = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let f = lump.get(key);
    if (f === undefined) { f = 0.82 + rand() * 0.36; lump.set(key, f); }
    v.fromBufferAttribute(p, i).multiplyScalar(f);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  const extent = maxExtent(geo);
  const rockGeo = faceted(geo, (c, n, out) => {
    out.setScalar(0.72 + faceNoise(c.x * 3.1, c.y * 2.7, c.z * 3.7) * 0.4);
  }, { ambient: 1 });
  const curve = new THREE.CatmullRomCurve3(BELT_SPINE, false, 'catmullrom', 0.6);
  const items = [];
  const pt = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const SAMPLES = 64;
  for (let i = 0; i < SAMPLES; i++) {
    curve.getPoint((i + 0.5) / SAMPLES, pt);
    const x = pt.x + (rand() - 0.5) * 46;
    const y = THREE.MathUtils.clamp(pt.y + (rand() - 0.5) * 36, 42, 162);
    const z = pt.z + (rand() - 0.5) * 46;
    const scale = 3.5 + rand() * 5.5;
    const radius = scale * extent + 0.25;
    // Carve the flight channel, keep clear of the moon, and leave the satellite's air alone.
    if (routeClearance(x, y, z) < radius + CHANNEL) continue;
    if (dist(MOON, x, y, z) < MOON.radius + radius + 30) continue;
    if (dist(EARTH, x, y, z) < EARTH.radius + radius + 40) continue;
    if (dist(SAT, x, y, z) < 26 + radius) continue;
    // Keep rocks apart by 12 units of hull padding (4 hull + up to 7 combined reach)
    // so contact handling never sees interpenetrating spheres or a trapped plane.
    let cramped = false;
    for (const it of items) {
      if (Math.hypot(it.pos.x - x, it.pos.y - y, it.pos.z - z) < radius + it.radius + 12) { cramped = true; break; }
    }
    if (cramped) continue;
    axis.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    const tint = rand();
    items.push({
      pos: new THREE.Vector3(x, y, z), axis,
      phase: rand() * Math.PI * 2, speed: 0.06 + rand() * 0.22,
      scale, radius, extent: scale * extent,
      tint: tint < 0.33 ? 0x9a8468 : tint < 0.66 ? 0x8d8175 : 0x767c86,
    });
  }
  // Every other rock first, so drawing only the first half thins the whole belt instead of cutting it short.
  items.splice(0, items.length, ...items.filter((_, i) => i % 2 === 0), ...items.filter((_, i) => i % 2 === 1));
  const mesh = new THREE.InstancedMesh(rockGeo, basic(), items.length);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; // instance positions live outside the unit geometry's bounds
  const col = new THREE.Color();
  items.forEach((it, i) => mesh.setColorAt(i, col.setHex(it.tint)));
  mesh.instanceColor.needsUpdate = true;
  return { mesh, items };
}

// A small static silhouette: hull, spar and two banded solar wings. No orbit, no
// collision entry — it is scenery, placed above the route's climb out.
function satellite() {
  const hull = new THREE.BoxGeometry(2.8, 2.8, 4.8);
  const spar = new THREE.BoxGeometry(12.4, 0.34, 0.34);
  const wingL = new THREE.BoxGeometry(8.5, 0.26, 3.2);
  wingL.translate(-5.85, 0, 0);
  const wingR = new THREE.BoxGeometry(8.5, 0.26, 3.2);
  wingR.translate(5.85, 0, 0);
  const parts = [
    faceted(hull, (c, n, out) => out.setHex(0x7a8290).multiplyScalar(0.95 + faceNoise(c.x, c.y, c.z) * 0.1), { ambient: 0.5 }),
    faceted(spar, (c, n, out) => out.setHex(0x596170), { ambient: 0.5 }),
    faceted(wingL, (c, n, out) => out.setHex(Math.floor((c.x + 20) / 1.5) % 2 ? 0x2b3d69 : 0x33477a), { ambient: 0.5 }),
    faceted(wingR, (c, n, out) => out.setHex(Math.floor((c.x + 20) / 1.5) % 2 ? 0x2b3d69 : 0x33477a), { ambient: 0.5 }),
  ];
  const mesh = new THREE.Mesh(mergeGeometries(parts), basic());
  mesh.position.set(SAT.x, SAT.y, SAT.z);
  mesh.rotation.set(0.42, -0.6, 0.18);
  return mesh;
}

// ---------------------------------------------------------------- assembly

export function createDeepSpace(root) {
  const rand = rng(0x5d3e55);
  const backdrop = new THREE.Group();
  backdrop.name = 'deep-space-backdrop';
  const stars = starField(rand);
  backdrop.add(skyDome(), stars, ...solarSystem());
  root.add(backdrop);

  const moonMesh = moon(rand);
  root.add(moonMesh);
  const earthMesh = earthCompanion();
  root.add(earthMesh);
  const { mesh: beltMesh, items } = belt(rand);
  root.add(beltMesh);
  root.add(satellite());

  const moonExtent = maxExtent(moonMesh.geometry);
  const bodies = [{
    x: MOON.x, y: MOON.y, z: MOON.z,
    extent: moonExtent,
    radius: Math.ceil(moonExtent * 4) / 4,
  }];
  const earthExtent = maxExtent(earthMesh.geometry);
  bodies.push({
    x: EARTH.x, y: EARTH.y, z: EARTH.z,
    extent: earthExtent,
    radius: Math.ceil(earthExtent * 4) / 4,
  });
  const planets = bodies.length;
  const rocks = items.map((it) => ({ x: it.pos.x, y: it.pos.y, z: it.pos.z, radius: it.radius, extent: it.extent }));
  bodies.push(...rocks);

  // Tumble only: positions and scales never move, so the collision radii above stay true.
  const dummy = new THREE.Object3D();
  const quat = new THREE.Quaternion();
  function update(time) {
    for (let i = 0; i < beltMesh.count; i++) {
      const it = items[i];
      quat.setFromAxisAngle(it.axis, it.phase + time * it.speed);
      dummy.position.copy(it.pos);
      dummy.quaternion.copy(quat);
      dummy.scale.setScalar(it.scale);
      dummy.updateMatrix();
      beltMesh.setMatrixAt(i, dummy.matrix);
    }
    beltMesh.instanceMatrix.needsUpdate = true;
  }
  update(0);

  // Draws the first `density` share of the stars and belt rocks. A rock that isn't drawn mustn't nudge
  // the plane either, so the bodies follow.
  function setDensity(density) {
    beltMesh.count = Math.floor(items.length * density);
    bodies.length = planets;
    for (let i = 0; i < beltMesh.count; i++) bodies.push(rocks[i]);
    stars.geometry.setDrawRange(0, Math.floor(stars.geometry.attributes.position.count * density));
  }

  return { backdrop, bodies, update, setDensity };
}