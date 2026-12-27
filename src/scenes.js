// Each scene sets the sky through the day, terrain, props, clouds, distant mountains
// and rings; flying, birds, sound and the day-night clock are shared.
//
// scene: {
//   nameKey (strings.js key), looks: compiled day-night keys (see daynight.js),
//   times: optional fixed time presets (id, labelKey, dayLength: Infinity, phase) for a scene whose clock
//          never runs; the Time button cycles only these and the first is the default (see clock.js),
//   either an island world:
//     kit: island colours, hills and props (see landscape.js),
//     layout: { bigChance: share of tiles holding a big island, bigRadius: [min, max] world units },
//   or a land world with lakes (water wherever the ground dips below y = 0):
//     ground: { height(x, z), color(h, slope, x, z, out), props(): { variants, kinds, spires },
//               place(rand, x0, z0, size, height): items for one tile, each drawn up to `ring` tiles away },
//     spire: { build(seed, variant): unit-height geometry; radiusAt(k): its radius at height fraction k, in units of
//            the instance's x scale (the plane is pushed out of it); scale(rand): instance scale; minScale },
//   or Deep Space (space: true): a fixed neighbourhood of planets, a moon and an asteroid belt — no sky,
//          water, terrain or weather. World puts one fixed light over src/deep-space.js's backdrop and
//          bodies; gates trace rings.route (a SPACE_ROUTE-style [[x, y, z], ...]) and the Time menu is
//          hidden there (times holds the single fixed preset).
//   spawn: { x, y, z, heading }: where the plane enters the scene (Deep Space only; the other scenes keep
//          flying on from wherever the last one left off);
//   starts: [{ x, y, z, heading }, ...]: hand-picked opening views, one drawn at random at each launch and never the
//          same one twice running (see start-pick.js); switching scenes ignores them. Keep them within about 3,000
//          units of the origin, with a landmark ahead and nothing to climb over in the first 8 seconds
//          (tests/starts.test.js checks);
//   clouds: { colors, puffs: [min, max] }, mountains: { far: [top, bottom], near: [top, bottom] },
//   rings: { geometry(), target, next, route? }: ring mesh and material settings for the ring to fly through
//          and the ones after; route lays them along a fixed path instead of ahead of the plane;
//   trail: 'contrails' or 'rainbow', trailColor: contrail tint (default white); plane: { faces: [left wing, right wing, keel], emissive } (see plane.js);
//   creatures: 'birds' or 'butterflies' (see birds.js); sound: 'calm' or 'musicbox' (see audio.js); balloons: true for candy hot-air balloons (see balloons.js);
//   boats: true for fishing boats on the water (see boats.js).
// }
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { compileKeys } from './daynight.js';
import { DAYLIGHT_TIMES } from './clock.js';
import { rng, pick, part, glowing, aoFactor, shadeByHeight } from './geometry.js';
import { BIG_R, BIG_H, house } from './landscape.js';
import { noise2, fbm, ridged, smoothstep } from './noise.js';
import { millTower, millRotor, softServe } from './sweets.js';
import { SPACE_ROUTE } from './deep-space.js';

// ---------------------------------------------------------------- islands: golden-hour sea with farms and pines

const ISLANDS = {
  sand: 0xead6a4,
  grass: 0x79b552,
  hills: [0x79b552, 0x6fad4c, 0x8abb58, 0x69a44e],
  dryGrass: 0xbfc062,
  trunk: 0x7a5236,
  leaves: 0x3f7f3a,
  leavesLight: 0x568f3e,
};

const islands = {
  nameKey: 'scene.islands',
  looks: compileKeys([
    {
      e: -0.3, zenith: 0x0a1230, horizon: 0x1b2747, below: 0x0b1626, sun: 0x000000,
      light: 0x8ea8e0, lightI: 0.45, sky: 0x3b4d80, ground: 0x0e1c26, hemiI: 0.55, water: 0x10304a, waterGlow: 0x0f2244,
      hazeFar: 0x2a3352, hazeNear: 0x1c2642, cloud: 0x2b3656, cloudI: 0.5, stars: 1, moon: 1,
    },
    {
      e: -0.06, zenith: 0x24366b, horizon: 0xd8948a, below: 0x3c4a6a, sun: 0xff8a5c,
      light: 0xff9f7a, lightI: 0.7, sky: 0x8a8cc0, ground: 0x283846, hemiI: 0.7, water: 0x214e66, waterGlow: 0x4a3c66,
      hazeFar: 0x9a86a6, hazeNear: 0x5e6690, cloud: 0x8a7fa0, cloudI: 0.5, stars: 0.35, moon: 0.5,
    },
    {
      e: 0.2, zenith: 0x3a6db5, horizon: 0xf7c89b, below: 0x9fb7c9, sun: 0xffe6b0,
      light: 0xffe0b5, lightI: 2.2, sky: 0xc9dcff, ground: 0x3d6b6a, hemiI: 1.1, water: 0x2f8aa3, waterGlow: 0x000000,
      hazeFar: 0xffffff, hazeNear: 0xffffff, cloud: 0xc4cde0, cloudI: 0.6, stars: 0, moon: 0,
    },
    {
      e: 0.75, zenith: 0x2a74d0, horizon: 0xbfe1f6, below: 0xa8c7da, sun: 0xfff4dc,
      light: 0xfff4e6, lightI: 2.6, sky: 0xdcecff, ground: 0x4c7d5c, hemiI: 1.25, water: 0x2e94b8, waterGlow: 0x000000,
      hazeFar: 0xd0e4f6, hazeNear: 0xc0d6ee, cloud: 0xdfe8f4, cloudI: 0.55, stars: 0, moon: 0,
    },
  ]),
  kit: {
    shore: ISLANDS.sand,
    lowland: ISLANDS.grass,
    hillColor: (i, seed) => ISLANDS.hills[(i + seed) % ISLANDS.hills.length],
    hillTop: { color: ISLANDS.dryGrass, from: 0.2, to: 0.62, most: 0.5 },
    hillJitter: 0.14,
    hills: { count: [3, 5], height: [14, 48] },
    walls: [0xfff3d6, 0xfffaf0, 0xffdcb4, 0xe8f1d8],
    roofs: [0xc4573a, 0xa8433a, 0x5d6572],
    barn: { wall: 0xa5483a, roof: 0x4e5662 },
    chimney: 0x9a6b57,
    dots: null,
    smallTree(parts, x, y, z, rand) {
      const h = 0.22 + rand() * 0.16;
      const crown = new THREE.ConeGeometry(0.09 + rand() * 0.05, h, 6);
      crown.translate(x, y + 0.08 + h / 2, z);
      const trunk = new THREE.CylinderGeometry(0.018, 0.024, 0.1, 5);
      trunk.translate(x, y + 0.05, z);
      parts.push(
        shadeByHeight(part(crown, ISLANDS.leaves), (v) => aoFactor(v, y + 0.08, h, 0.65)),
        shadeByHeight(part(trunk, ISLANDS.trunk), (v) => aoFactor(v, y, 0.1, 0.6)),
      );
    },
    // Open pine cones, 6 triangles each.
    bigTree(parts, x, y, z, rand) {
      const h = (9 + rand() * 8) / BIG_H;
      const cone = new THREE.ConeGeometry((3 + rand() * 2.5) / BIG_R, h, 6, 1, true);
      cone.translate(x, y + h / 2 - 0.006, z);
      const pine = part(cone, rand() < 0.5 ? ISLANDS.leaves : ISLANDS.leavesLight);
      parts.push(shadeByHeight(pine, (v) => aoFactor(v, y - 0.006, h, 0.65)));
    },
  },
  layout: { bigChance: 0.22, bigRadius: [150, 260] },
  clouds: { colors: [0xffffff], puffs: [5, 8] },
  mountains: { far: [0xc7b6c4, 0xe9c3a6], near: [0x8e9fbe, 0xd8b9a3] },
  rings: {
    geometry: () => new THREE.TorusGeometry(7, 0.75, 8, 28),
    target: { color: 0xffc83d, emissive: 0xff8a00, emissiveIntensity: 0.6 },
    next: { color: 0xfff0c0, emissive: 0xffcf73, emissiveIntensity: 0.3, transparent: true, opacity: 0.5 },
    confetti: false,
  },
  trail: 'contrails',
  plane: { faces: [0xfbf8f0, 0xf1ece0, 0xd9d2c2], emissive: 0x8f887a },
  creatures: 'birds',
  sound: 'calm',
  balloons: false,
  boats: true,
  starts: [
    { x: 790, y: 43, z: -540, heading: 0.25 }, // low towards a long village island and its round neighbour
    { x: 200, y: 55, z: 2120, heading: -2.92 }, // past a farmstead on its own little island
    { x: -2180, y: 49, z: -1620, heading: 1.58 }, // west between a wooded ridge and a knoll, into the evening sun
    { x: -2380, y: 78, z: 1140, heading: -2.15 }, // along the shore of a big hilly island
    { x: -230, y: 121, z: -10, heading: -0.35 }, // high over the archipelago
  ],
};

// ---------------------------------------------------------------- candy kingdom

const CANDY = {
  cookie: 0xd9a05b,
  hills: [0xffa8cb, 0xd2b8f5, 0xffe9a3, 0xffc6a5, 0xa9ead0],
  bright: [0xff4f86, 0xff8a3d, 0xffcc33, 0x5fcf6f, 0x4fb8ff, 0xb57bff, 0xff6fd0],
  stick: 0xfff6ee,
  white: 0xfffaf6,
  canes: [[0xe8384f, 0xfffaf6], [0xff6fae, 0xfffaf6], [0x3fbf7f, 0xfffaf6]],
  dough: 0xd99a55,
  icing: 0xff8fbf,
};

// Candy props are modelled in world units at the origin; `t` is a hook applied to each part before merging
// (identity for props instanced on the land, see propVariant).
const asIs = (g) => g;

// Lets a prop part sway in the wind: 0 at its base, `amount` world units at height `top` (local y) and above.
function swayable(g, top, amount) {
  const p = g.attributes.position;
  const w = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) w[i] = amount * Math.max(0, Math.min(1, p.getY(i) / top)) ** 1.5;
  g.setAttribute('sway', new THREE.BufferAttribute(w, 1));
  return g;
}

// A candy cane standing on y = 0: striped shaft, a hook of `arcs` striped pieces, and a short stub hanging down.
// sway: world units its top moves in the wind (0 for the giant spire canes).
function candyCane(parts, t, { height, radius, hook, bands, sides, colors, arcs = 4, sway = 0 }) {
  const shaftTop = height - hook - radius;
  const band = shaftTop / bands;
  const add = (g, color) => parts.push(part(t(sway ? swayable(g, height, sway) : g), color));
  for (let i = 0; i < bands; i++) {
    const g = new THREE.CylinderGeometry(radius, radius, band, sides, 1, true);
    g.translate(0, band * (i + 0.5), 0);
    add(g, colors[i % 2]);
  }
  // Torus arcs start at angle 0 (the hook's free end, x = 2·hook) and the last one ends at π, on top of the shaft.
  for (let i = 0; i < arcs; i++) {
    const g = new THREE.TorusGeometry(hook, radius, sides, 2, Math.PI / arcs);
    g.rotateZ((Math.PI / arcs) * i);
    g.translate(hook, shaftTop, 0);
    add(g, colors[(bands + arcs - 1 - i) % 2]);
  }
  const stub = new THREE.CylinderGeometry(radius, radius, hook * 0.6, sides, 1, true);
  stub.translate(2 * hook, shaftTop - hook * 0.3, 0);
  add(stub, colors[(bands + arcs) % 2]);
}

function stick(parts, t, height, radius, top, sway) {
  const g = new THREE.CylinderGeometry(radius, radius, height, 3, 1, true);
  g.translate(0, height / 2, 0);
  parts.push(part(t(swayable(g, top, sway)), CANDY.stick));
}

// A round lollipop: a faceted ball on a stick (26 triangles).
function ballLollipop(parts, t, rand, size = 1) {
  const h = (6 + rand() * 4) * size, r = (2.2 + rand() * 1.1) * size;
  const top = h + r * 1.8, sway = 0.55 * size;
  stick(parts, t, h + r * 0.5, 0.35 * size, top, sway);
  const g = new THREE.IcosahedronGeometry(r, 0);
  g.translate(0, h + r * 0.8, 0);
  parts.push(part(t(swayable(g, top, sway)), pick(rand, CANDY.bright)));
}

// A flat swirl lollipop: a disc of concentric colour bands on both faces, a rim, on a stick (54 triangles as a tree).
function swirlLollipop(parts, t, rand, size = 1, segments = 6, bands = 2) {
  const h = (7 + rand() * 4) * size, r = (2.8 + rand() * 1.2) * size, th = 0.7 * size;
  const colors = [pick(rand, CANDY.bright), CANDY.white, pick(rand, CANDY.bright)];
  const cy = h + r * 0.85;
  const top = cy + r, sway = 0.55 * size;
  stick(parts, t, cy, 0.35 * size, top, sway);
  for (let i = 0; i < bands; i++) {
    const inner = (r * i) / bands, outer = (r * (i + 1)) / bands;
    for (const side of [1, -1]) {
      const g = i === 0 ? new THREE.CircleGeometry(outer, segments) : new THREE.RingGeometry(inner, outer, segments);
      if (side < 0) g.rotateY(Math.PI);
      g.translate(0, cy, (side * th) / 2);
      parts.push(part(t(swayable(g, top, sway)), colors[i % colors.length]));
    }
  }
  const rim = new THREE.CylinderGeometry(r, r, th, segments, 1, true);
  rim.rotateX(Math.PI / 2);
  rim.translate(0, cy, 0);
  parts.push(part(t(swayable(rim, top, sway)), colors[(bands - 1) % colors.length]));
}

// A candy castle about 50 units across: pink curtain walls with icing trim and a chocolate door, four round
// corner towers and a taller keep, each under an ice-cream-coloured cone roof with a cherry. Sunk 6 units into the
// ground so it sits on uneven land.
function castle(parts, t, rand) {
  const WALL = 0xffb6d5, KEEP = 0xffe2ee, LAVENDER = 0xd9c2f5, ICING = 0xfffaf6, DOOR = 0x6b3a22, CHERRY = 0xe8384f;
  const ROOFS = [0xa9ead0, 0xff8fbf, 0xffe39a, 0xc8a8f0];
  const BASE = -6, S = 22;
  const box = (w, h, d, x, y, z, color) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y + h / 2, z);
    parts.push(part(t(g), color));
  };
  const tower = (x, z, r, top, wall) => {
    const body = new THREE.CylinderGeometry(r, r * 1.05, top - BASE, 8);
    body.translate(x, (top + BASE) / 2, z);
    const band = new THREE.CylinderGeometry(r * 1.15, r * 1.15, 1.6, 8);
    band.translate(x, top - 0.8, z);
    const roof = new THREE.ConeGeometry(r * 1.25, r * 2.3, 8);
    roof.translate(x, top + r * 1.15, z);
    const cherry = new THREE.IcosahedronGeometry(r * 0.28, 0);
    cherry.translate(x, top + r * 2.45, z);
    parts.push(part(t(body), wall), part(t(band), ICING), part(t(roof), pick(rand, ROOFS)), part(t(cherry), CHERRY));
  };
  for (const s of [-1, 1]) {
    box(2 * S, 24, 3, 0, BASE, s * S, WALL);
    box(3, 24, 2 * S, s * S, BASE, 0, WALL);
    box(2 * S + 1, 1.4, 4, 0, 18, s * S, ICING);
    box(4, 1.4, 2 * S + 1, s * S, 18, 0, ICING);
  }
  box(8, 14, 3.6, 0, BASE, S, DOOR);
  box(18, 36, 18, 0, BASE, 0, KEEP);
  let i = 0;
  for (const x of [-S, S]) for (const z of [-S, S]) tower(x, z, 6, 30, i++ % 2 ? LAVENDER : WALL);
  tower(0, 0, 7, 50, WALL);
  // Windows that glow at night: two on each face of the keep, one on each corner tower facing out.
  const window = (x, y, z, angle, w, h) => {
    const g = new THREE.PlaneGeometry(w, h);
    g.rotateY(angle);
    g.translate(x, y, z);
    parts.push(part(t(glowing(g)), 0xffd27a));
  };
  for (let f = 0; f < 4; f++) {
    const a = (f * Math.PI) / 2, nx = Math.sin(a), nz = Math.cos(a);
    for (const off of [-4, 4]) window(nx * 9.05 + nz * off, 22, nz * 9.05 - nx * off, a, 2.4, 3.6);
  }
  for (const x of [-S, S]) for (const z of [-S, S]) {
    const a = Math.atan2(x, z), nx = Math.sin(a), nz = Math.cos(a);
    window(x + nx * 6.1, 20, z + nz * 6.1, a, 2.2, 3.4);
  }
}

// A gumdrop: a squat frustum with a flat top (20 triangles).
function gumdrop(parts, t, rand, size = 1) {
  const r = (1.8 + rand() * 0.9) * size, h = (2.2 + rand() * 1.0) * size;
  const g = new THREE.CylinderGeometry(r * 0.55, r, h, 5);
  g.translate(0, h / 2, 0);
  parts.push(part(t(g), pick(rand, CANDY.bright)));
}

// A giant gummy bear sitting with its legs stretched forward, about 40 units tall, facing +z: body and head
// (smooth-ish), ears, snout, arms and legs, two eyes and a nose. One gummy colour (~360 triangles).
function gummyBear(parts, color) {
  const blob = (r, detail, sx, sy, sz, x, y, z, c = color) => {
    const g = new THREE.IcosahedronGeometry(r, detail);
    g.scale(sx, sy, sz);
    g.translate(x, y, z);
    parts.push(part(g, c));
  };
  blob(10, 1, 1, 1.25, 0.9, 0, 12, 0); // body
  blob(8, 1, 1, 0.92, 0.9, 0, 30, 0.5); // head
  for (const s of [-1, 1]) {
    blob(3, 0, 1, 1, 0.6, s * 6, 36.5, 0); // ears
    blob(3.6, 0, 1, 2, 1, s * 10, 15, 2); // arms
    blob(4.2, 0, 1, 1, 2, s * 5.5, 3, 8); // legs
    blob(1, 0, 1, 1, 1, s * 3, 32, 7, 0x3a1a1a); // eyes
  }
  blob(3.2, 0, 1, 0.8, 1, 0, 28, 7); // snout
  blob(1.2, 0, 1, 1, 1, 0, 29.5, 9.8, 0x3a1a1a); // nose
}

// A cotton-candy tree: two or three fluffy puffs on a paper stick (~50 triangles).
function cottonCandyTree(parts, t, rand, color) {
  const h = 8 + rand() * 3;
  const top = h + 6;
  stick(parts, t, h, 0.35, top, 0.6);
  const puffs = 2 + Math.floor(rand() * 2);
  for (let i = 0; i < puffs; i++) {
    const r = 2.6 + rand() * 1.2;
    const g = new THREE.IcosahedronGeometry(r, 0);
    g.translate((rand() - 0.5) * 2.4, h + 1.5 + i * 1.6, (rand() - 0.5) * 2.4);
    parts.push(part(t(swayable(g, top, 0.6)), color));
  }
}

// An ice-cream tree: a waffle cone standing point down, a scoop and a cherry on top (~40 triangles).
function iceCreamTree(parts, t, rand, scoop) {
  const h = 7 + rand() * 3, r = 2.2 + rand() * 0.6;
  const top = h + r * 2.4;
  const cone = new THREE.ConeGeometry(r, h, 6, 1, true);
  cone.rotateX(Math.PI);
  cone.translate(0, h / 2, 0);
  parts.push(part(t(swayable(cone, top, 0.4)), 0xe0a860));
  const ball = new THREE.IcosahedronGeometry(r * 1.15, 0);
  ball.translate(0, h + r * 0.7, 0);
  parts.push(part(t(swayable(ball, top, 0.4)), scoop));
  const cherry = new THREE.IcosahedronGeometry(r * 0.3, 0);
  cherry.translate(0, h + r * 1.85, 0);
  parts.push(part(t(swayable(cherry, top, 0.4)), 0xe8384f));
}

// ---------------------------------------------------------------- candy land: rolling frosting hills, soda lakes

// Height in world units. Rolling land around y = 24, ridged mountain ranges where a broad mask allows them (peaks up
// to ~120), and lake basins dug below the water (y = 0) over about 13% of the land.
function candyHeight(x, z) {
  const rolling = fbm(x / 650, z / 650, 4, 1);
  const crest = ridged(x / 520, z / 520, 4, 7);
  const range = smoothstep(-0.05, 0.45, fbm(x / 1700, z / 1700, 2, 13));
  const lake = smoothstep(0.18, 0.42, fbm(x / 1000, z / 1000, 3, 29));
  return 24 + rolling * 16 + range * crest * 95 - lake * 58;
}

const LAND = Object.fromEntries(Object.entries({
  cookie: 0xd9a05b, mint: 0xbff3dc, vanilla: 0xfff0d8, pink: 0xffb0cf, lavender: 0xd2b8f5, icing: 0xfffaf6, berry: 0xf08bb0,
}).map(([k, v]) => [k, new THREE.Color(v)]));

// Mint and vanilla frosting in patches on the lowland, pink higher up, lavender on the mountains, white icing caps on
// the peaks, deeper berry pink on steep faces, cookie beaches along the lakes.
function candyColor(h, slope, x, z, out) {
  out.copy(noise2(x / 300, z / 300, 5) > 0.1 ? LAND.vanilla : LAND.mint);
  out.lerp(LAND.pink, smoothstep(30, 48, h));
  out.lerp(LAND.lavender, smoothstep(60, 78, h));
  out.lerp(LAND.icing, smoothstep(88, 98, h));
  out.lerp(LAND.berry, smoothstep(0.9, 1.6, slope) * 0.55);
  out.lerp(LAND.cookie, 1 - smoothstep(2, 6, h));
  return out;
}

// One prop variant, normalised to unit space by `size` world units (instances are scaled back up), with its sway
// distances normalised the same way. ao: [base, reach, floor] of the occlusion baked into its foot (see aoFactor),
// in world units; base is about where the ground meets it.
function propVariant(size, build, ao = null) {
  const parts = [];
  build(parts);
  const g = mergeGeometries(parts);
  if (ao) shadeByHeight(g, (y) => aoFactor(y, ...ao));
  g.scale(1 / size, 1 / size, 1 / size);
  const sway = g.attributes.sway.array;
  for (let i = 0; i < sway.length; i++) sway[i] /= size;
  return g;
}

const PROP = 20; // world units per unit for small props and houses
const LANDMARK = 40; // for castles and giant lollipops

// The tower and sails share a draw call. Only the sails have a nonzero pivot height.
function windmillGeometry() {
  const tower = propVariant(LANDMARK, millTower, [0, 16, 0.65]);
  const rotor = propVariant(LANDMARK, millRotor);
  const pivot = 21 / LANDMARK;
  rotor.translate(0, pivot, 8 / LANDMARK);
  const geo = mergeGeometries([tower, rotor]);
  const pivots = new Float32Array(geo.attributes.position.count);
  pivots.fill(pivot, tower.attributes.position.count);
  geo.setAttribute('pivot', new THREE.BufferAttribute(pivots, 1));
  return geo;
}

// The prop variants: geometries plus, per kind, the variant indexes; spires are the giant candy canes.
// footprints: per variant, the radius of the contact shadow under it, in units of the instance's x scale (0: none).
function candyProps() {
  const variants = [];
  const footprints = [];
  const kinds = {};
  // shadow: radius of the contact shadow, in the world units the variant was modelled in.
  const add = (kind, geo, shadow, size = PROP) => {
    (kinds[kind] ??= []).push(variants.length);
    variants.push(geo);
    footprints.push(shadow / size);
  };
  for (const seed of [1, 2, 3, 4]) add('ball', propVariant(PROP, (p) => ballLollipop(p, asIs, rng(seed)), [0.8, 6, 0.6]), 4.5);
  for (const seed of [5, 6, 7]) add('swirl', propVariant(PROP, (p) => swirlLollipop(p, asIs, rng(seed)), [0.8, 6, 0.6]), 4);
  for (const seed of [8, 9, 10]) add('gumdrop', propVariant(PROP, (p) => gumdrop(p, asIs, rng(seed)), [0.8, 2.2, 0.6]), 4);
  add('cane', propVariant(PROP, (p) => candyCane(p, asIs, { height: 10, radius: 0.45, hook: 1.4, bands: 3, sides: 5, arcs: 3, colors: CANDY.canes[0], sway: 0.3 }), [0.8, 5, 0.6]), 3);
  const WALLS = [0xb8733f, 0xa9652f, 0xc4844f], ROOFS = [0xfffbf7, 0xffe2ee, 0xfffbf7];
  for (let i = 0; i < 3; i++) {
    add('house', propVariant(PROP, (p) => house(p, {
      x: 0, z: 0, angle: 0, w: 9 + i, d: 7.5, y0: -2, y1: 6, rh: 4.5, wall: WALLS[i], roof: ROOFS[i],
      chimney: i === 1 ? 0 : 1, chimneyColor: 0xff8db5, dots: [CANDY.bright[i], CANDY.bright[i + 3]], unit: 75,
    })), 11);
  }
  add('castle', propVariant(LANDMARK, (p) => castle(p, asIs, rng(11)), [0, 16, 0.65]), 42, LANDMARK);
  for (const seed of [12, 13]) add('giant', propVariant(LANDMARK, (p) => swirlLollipop(p, asIs, rng(seed), 3.4, 12, 3), [1, 20, 0.6]), 10, LANDMARK);
  // Spires are modelled 1 unit tall, so their shadow is already in units of their scale.
  for (const [seed, variant] of [[5, 0], [9, 1]]) add('spire', shadeByHeight(candy.spire.build(seed, variant), (y) => aoFactor(y, 0.03, 0.25, 0.6)), 0.14, 1);
  for (const color of [0xff3b4a, 0x4fd65a, 0xff9a2e, 0xffd84a]) add('bear', propVariant(LANDMARK, (p) => gummyBear(p, color), [2, 16, 0.65]), 17, LANDMARK);
  for (const [seed, color] of [[14, 0xffb3d9], [15, 0xa8d8ff], [16, 0xd9b8ff]]) add('cotton', propVariant(PROP, (p) => cottonCandyTree(p, asIs, rng(seed), color), [0.8, 12, 0.65]), 4.5);
  for (const [seed, scoop] of [[17, 0xff9cc4], [18, 0xa9ead0], [19, 0xfff3dc]]) add('icecream', propVariant(PROP, (p) => iceCreamTree(p, asIs, rng(seed), scoop), [0.8, 10, 0.6]), 4);
  add('mill', windmillGeometry(), 14, LANDMARK);
  // The soft-serve peak is a mountain buried in a hill: no shadow under it.
  add('peak', propVariant(LANDMARK, softServe, [-10, 30, 0.75]), 0, LANDMARK);
  return { variants, footprints, kinds, spires: kinds.spire };
}

const yTurn = (rand) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI * 2);

// Place villages, landmarks and forests on dry ground. `ring`: small props show
// within 1 tile of the player, villages within 2, landmarks always.
function candyPlace(rand, x0, z0, size, height) {
  const { kinds } = candyKinds;
  const items = [];
  const taken = [];
  const free = (x, z, r) => !taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + r);
  const inTile = (margin) => [x0 + margin + rand() * (size - 2 * margin), z0 + margin + rand() * (size - 2 * margin)];
  // Lowest and highest ground on a circle of radius r (and its centre).
  const span = (x, z, r) => {
    let lo = height(x, z), hi = lo;
    for (let k = 0; k < 8; k++) {
      const h = height(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    return { lo, hi };
  };
  const put = (kind, x, y, z, scale, ring) => {
    items.push({ variant: pick(rand, kinds[kind]), position: new THREE.Vector3(x, y, z), rotation: yTurn(rand), scale, ring });
  };
  const uniform = (s) => new THREE.Vector3(s, s, s);

  if (rand() < 0.12) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const [x, z] = inTile(60);
      const s = span(x, z, 40);
      if (s.lo < 4 || s.hi - s.lo > 7) continue;
      put('castle', x, s.lo - 1, z, uniform(LANDMARK), 3);
      taken.push({ x, z, r: 48 });
      break;
    }
  }
  if (rand() < 0.4) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const [cx, cz] = inTile(70);
      const s = span(cx, cz, 30);
      if (s.lo < 4 || s.hi - s.lo > 12 || !free(cx, cz, 50)) continue;
      const firstHouse = items.length;
      const houses = 4 + Math.floor(rand() * 4);
      for (let i = 0; i < houses; i++) {
        const a = rand() * Math.PI * 2, d = 12 + rand() * 40;
        const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        const h = span(x, z, 6);
        if (h.lo < 3 || h.hi - h.lo > 4 || !free(x, z, 9)) continue;
        put('house', x, h.lo - 0.5, z, uniform(PROP * (0.9 + rand() * 0.2)), 2);
        taken.push({ x, z, r: 9 });
      }
      // Find a dry spot for a windmill on the village outskirts.
      if (items.length > firstHouse) {
        for (let i = 0; i < 4; i++) {
          const a = i * Math.PI / 2;
          const x = cx + Math.cos(a) * 48, z = cz + Math.sin(a) * 48;
          if (!free(x, z, 20)) continue;
          const base = span(x, z, 10);
          if (base.lo <= 4 || base.hi - base.lo >= 5) continue;
          put('mill', x, base.lo, z, uniform(LANDMARK), 2);
          taken.push({ x, z, r: 20 });
          break;
        }
      }
      break;
    }
  }
  if (rand() < 0.35) {
    const [x, z] = inTile(30);
    const h = height(x, z);
    if (h > 4 && free(x, z, 20)) {
      put('giant', x, h - 1, z, uniform(LANDMARK * (0.9 + rand() * 0.2)), 3);
      taken.push({ x, z, r: 20 });
    }
  }
  if (rand() < 0.25) {
    const [x, z] = inTile(30);
    const h = height(x, z);
    if (h > 2 && free(x, z, 15)) {
      put('spire', x, h - 2, z, candy.spire.scale(rand), 3);
      taken.push({ x, z, r: 15 });
    }
  }
  // A giant gummy bear sitting on high ground, looking out over the land.
  if (rand() < 0.15) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const [x, z] = inTile(40);
      const s = span(x, z, 16);
      if (s.lo < 40 || s.hi - s.lo > 10 || !free(x, z, 22)) continue;
      put('bear', x, s.lo - 2, z, uniform(LANDMARK * (0.9 + rand() * 0.25)), 3);
      taken.push({ x, z, r: 22 });
      break;
    }
  }
  // Bury the base in an existing hill, clear of other landmarks.
  if (rand() < 0.22) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const [x, z] = inTile(65);
      const h = height(x, z);
      if (h < 36 || !free(x, z, 51)) continue;
      const base = span(x, z, 51);
      if (base.lo < 12 || base.hi - base.lo > 30) continue;
      put('peak', x, base.lo + 12, z, uniform(LANDMARK), 3);
      taken.push({ x, z, r: 51 });
      break;
    }
  }
  const tree = (x, z) => {
    const h = height(x, z);
    const pickKind = rand();
    if (h < 3 || !free(x, z, 4)) return;
    const kind = pickKind < 0.3 ? 'ball' : pickKind < 0.42 ? 'swirl' : pickKind < 0.57 ? 'cotton' : pickKind < 0.7 ? 'icecream' : pickKind < 0.96 ? 'gumdrop' : 'cane';
    put(kind, x, h - 0.8, z, uniform(PROP * (0.85 + rand() * 0.35)), 1);
  };
  const clusters = 2 + Math.floor(rand() * 3);
  for (let c = 0; c < clusters; c++) {
    const [cx, cz] = inTile(40);
    const n = 8 + Math.floor(rand() * 9);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * 70;
      tree(cx + Math.cos(a) * d, cz + Math.sin(a) * d);
    }
  }
  for (let i = 0; i < 8; i++) tree(...inTile(10));
  return items;
}

// Variant indexes only (no geometry), for placement outside a World (and tests).
const candyKinds = {
  get kinds() {
    if (!this.cache) {
      const k = {};
      let i = 0;
      for (const [kind, n] of [['ball', 4], ['swirl', 3], ['gumdrop', 3], ['cane', 1], ['house', 3], ['castle', 1], ['giant', 2], ['spire', 2], ['bear', 4], ['cotton', 3], ['icecream', 3], ['mill', 1], ['peak', 1]]) {
        k[kind] = Array.from({ length: n }, () => i++);
      }
      this.cache = k;
    }
    return this.cache;
  },
};

// A donut ring: golden dough, pink icing on both faces, sprinkles.
function donutGeometry() {
  const rand = rng(77);
  const R = 7, tube = 2.1, icingTube = 2.15, flat = 0.55, lift = 1.0;
  const parts = [part(new THREE.TorusGeometry(R, tube, 8, 20), CANDY.dough)];
  for (const side of [1, -1]) {
    const icing = new THREE.TorusGeometry(R, icingTube, 8, 20);
    icing.scale(1, 1, flat);
    icing.translate(0, 0, side * lift);
    parts.push(part(icing, CANDY.icing));
    for (let i = 0; i < 20; i++) {
      const a = rand() * Math.PI * 2, rho = (rand() * 2 - 1) * 1.3;
      const g = new THREE.BoxGeometry(0.9, 0.22, 0.22);
      g.rotateZ(rand() * Math.PI);
      const surface = lift + icingTube * flat * Math.sqrt(1 - (rho / icingTube) ** 2);
      g.translate(Math.cos(a) * (R + rho), Math.sin(a) * (R + rho), side * (surface + 0.04));
      parts.push(part(g, rand() < 0.2 ? CANDY.white : pick(rand, CANDY.bright)));
    }
  }
  return mergeGeometries(parts);
}

const candy = {
  nameKey: 'scene.candy',
  rainbow: true,
  times: DAYLIGHT_TIMES,
  // No night key: Candy never reaches it; the looks start at dusk.
  looks: compileKeys([
    {
      e: -0.06, zenith: 0x3b2f7a, horizon: 0xff9fb8, below: 0x5a4a8a, sun: 0xff8fa8,
      light: 0xffa8c0, lightI: 0.75, sky: 0xb49ae0, ground: 0x3a3058, hemiI: 0.75, water: 0x4a6ab0, waterGlow: 0x6a4a90,
      hazeFar: 0xd8a0c8, hazeNear: 0x9a86c0, cloud: 0xd890b8, cloudI: 0.55, stars: 0.35, moon: 0.5,
    },
    {
      e: 0.2, zenith: 0x7aa6f0, horizon: 0xffc8dc, below: 0xd8c0e0, sun: 0xfff0d0,
      light: 0xffe6e0, lightI: 2.1, sky: 0xf0dcff, ground: 0x8a6a8a, hemiI: 1.15, water: 0x6fd8e8, waterGlow: 0x123e4a,
      hazeFar: 0xffffff, hazeNear: 0xffffff, cloud: 0xffc0dc, cloudI: 0.55, stars: 0, moon: 0,
    },
    {
      e: 0.75, zenith: 0x6fb0f5, horizon: 0xffe0ee, below: 0xe0d0ea, sun: 0xfff8ec,
      light: 0xfff4f4, lightI: 2.5, sky: 0xf4e8ff, ground: 0x9a7a9a, hemiI: 1.3, water: 0x66e0ee, waterGlow: 0x103a46,
      hazeFar: 0xf4dcf0, hazeNear: 0xead0f0, cloud: 0xffd0e4, cloudI: 0.5, stars: 0, moon: 0,
    },
  ]),
  ground: { height: candyHeight, color: candyColor, props: candyProps, place: candyPlace },
  spire: {
    // A giant candy cane, 1 unit tall: shaft radius 0.065 up to 0.765, hook reaching 0.405 out from the shaft.
    build(seed, variant) {
      const parts = [];
      candyCane(parts, (g) => g, { height: 1, radius: 0.065, hook: 0.17, bands: 8, sides: 8, colors: CANDY.canes[variant % 2] });
      return mergeGeometries(parts);
    },
    radiusAt: (k) => (k < 0.62 ? 0.07 : 0.42),
    scale(rand) {
      const s = 50 + rand() * 50;
      return new THREE.Vector3(s, s, s);
    },
    minScale: 50,
  },
  clouds: { colors: [0xffb8d9, 0xffd1e6, 0xfff0f6], puffs: [4, 6] },
  mountains: { far: [0xf0c0e0, 0xffd6e8], near: [0xc8a8e8, 0xf6c6de] },
  rings: {
    geometry: donutGeometry,
    target: { vertexColors: true, emissive: 0xff7fb0, emissiveIntensity: 0.25 },
    next: { vertexColors: true, emissive: 0xffd6e6, emissiveIntensity: 0.15, transparent: true, opacity: 0.55 },
    confetti: true,
  },
  trail: 'rainbow',
  plane: { faces: [0xffd2e6, 0xffc2dc, 0xf0a2c4], emissive: 0xa0667e },
  creatures: 'butterflies',
  sound: 'musicbox',
  balloons: true,
  boats: false,
  starts: [
    { x: -2250, y: 77, z: -680, heading: -0.07 }, // a castle, a second one beyond it
    { x: 20, y: 97, z: -470, heading: 1.84 }, // gummy bears in the pink hills
    { x: -540, y: 94, z: 430, heading: 0.82 }, // a soft-serve peak
    { x: 610, y: 76, z: 1930, heading: -1.77 }, // a windmill village on the mint meadows
    { x: -1210, y: 51, z: 1080, heading: -2.97 }, // over a soda lake to a giant candy cane
  ],
};

// ---------------------------------------------------------------- deep space: fixed planets, one moon, an asteroid belt

// The plane enters 140 units before the first route waypoint, facing the second, so the gates and the
// neighbourhood run ahead of it instead of behind.
const [routeX, routeY, routeZ] = SPACE_ROUTE[0];
const legX = SPACE_ROUTE[1][0] - routeX;
const legZ = SPACE_ROUTE[1][2] - routeZ;
const legLen = Math.hypot(legX, legZ) || 1;
const SPACE_SPAWN = {
  x: routeX - (legX / legLen) * 140,
  y: routeY,
  z: routeZ - (legZ / legLen) * 140,
  heading: Math.atan2(-legX, -legZ),
};

const space = {
  nameKey: 'scene.space',
  // The one fixed view: no clock to run, so the Time button stays hidden (see main.js).
  times: [{ id: 'space', labelKey: 'scene.space', dayLength: Infinity, phase: 0.75 }],
  space: true,
  spawn: SPACE_SPAWN,
  rings: {
    geometry: () => new THREE.TorusGeometry(7, 0.45, 8, 32),
    target: { color: 0xd8ecff, emissive: 0x9fc9ff, emissiveIntensity: 0.6 },
    next: { color: 0x9fc0e0, emissive: 0x7ba6d8, emissiveIntensity: 0.25, transparent: true, opacity: 0.45 },
    confetti: false,
    route: SPACE_ROUTE,
  },
  trail: 'contrails',
  trailColor: 0xcfe2ff,
  // A darker plane that still reads against the dark: cool grey-blue faces with a faint blue lift.
  plane: { faces: [0x8298b2, 0x6e85a0, 0x587089], emissive: 0x3d5570 },
  sound: 'calm',
};

export const SCENES = { islands, candy, space };
export const SCENE_ORDER = ['islands', 'candy', 'space'];
