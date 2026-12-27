// Island builders for island scenes. A scene's `kit` supplies the colours and the props (trees...); the layout
// (hills, villages, forests) is the same everywhere. house() is shared with land scenes.
//
// kit: {
//   shore, lowland: colours; hillColor(i, seed): colour of hill i (no randomness, so layouts stay put);
//   hillTop: { color, from, to, most }: hills blend towards this colour between two heights (unit space), by `most` at the top;
//   hillJitter: how lumpy small-island hills are; hills: { count: [min, max], height: [min, max] world units } on big islands;
//   walls, roofs: colour lists; barn: { wall, roof }; chimney: colour; dots: colours of gumdrops on roof ridges, or null;
//   smallTree(parts, x, y, z, rand): a tree on a small island (unit space, about 50 world units per unit);
//   bigTree(parts, x, y, z, rand): a tree on a big island (unit space, BIG_R / BIG_H world units per unit).
// }
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, pick, jitter, part, surfaceHeight, solid, glowing, shadeByHeight, tintByHeight } from './geometry.js';

// Big islands are instanced at about BIG_R horizontally and BIG_H vertically (see World). Their props are sized in
// world units divided by those, so they match the ones on small islands.
export const BIG_R = 200;
export const BIG_H = 85;

// Box walls (16 triangles, open top and bottom) under a gabled roof with eaves (8), plus an optional chimney (10)
// and optional gumdrops on the ridge (8 each). The walls run from y0 (sunk into the hill) to y1; the ridge runs
// along local x. `unit` sizes the eaves, chimney and gumdrops: BUILDING_SCALE suits small islands; big islands
// pass a smaller one.
const BUILDING_SCALE = 1.7;
// Baked occlusion on the walls: darker towards the ground and under the eaves, full colour in between (at
// WALL_LIT of the way up, the extra ring of vertices that splits each wall in two).
const WALL_BASE_AO = 0.62;
const EAVE_AO = 0.7;
const WALL_LIT = 0.6;
export function house(parts, { x, z, angle, w, d, y0, y1, rh, wall, roof, chimney, chimneyColor, dots = null, unit = BUILDING_SCALE }) {
  const m = new THREE.Matrix4().makeRotationY(angle).setPosition(x, 0, z);
  const hx = w / 2, hz = d / 2, ov = 0.008 * unit;
  const ex = hx + ov, ez = hz + ov, yr = y1 + rh;
  const ym = y0 + (y1 - y0) * WALL_LIT, band = (y1 - y0) * 0.1;
  const sides = [[-hx, -hz, hx, -hz], [-hx, hz, hx, hz], [-hx, -hz, -hx, hz], [hx, -hz, hx, hz]];
  const walls = solid(sides.flatMap(([ax, az, bx, bz]) => [[y0, ym], [ym, y1]].map(
    ([lo, hi]) => [[ax, lo, az], [bx, lo, bz], [bx, hi, bz], [ax, hi, az]],
  )), [0, (y0 + y1) / 2, 0], m, wall);
  parts.push(shadeByHeight(walls, (y) => (y > ym + band ? EAVE_AO : y < ym - band ? WALL_BASE_AO : 1)));
  const winW = w * 0.16, winH = (y1 - y0) * 0.28, winY = y1 - (y1 - y0) * 0.38;
  for (const side of [1, -1]) {
    for (const wx of [-w * 0.25, w * 0.25]) {
      const g = new THREE.PlaneGeometry(winW, winH);
      if (side < 0) g.rotateY(Math.PI);
      g.translate(wx, winY, side * (hz + 0.004 * unit));
      g.applyMatrix4(m);
      parts.push(part(glowing(g), 0xffd27a));
    }
  }
  parts.push(solid([
    [[-ex, y1, -ez], [ex, y1, -ez], [ex, yr, 0], [-ex, yr, 0]],
    [[-ex, y1, ez], [ex, y1, ez], [ex, yr, 0], [-ex, yr, 0]],
    [[-ex, y1, -ez], [-ex, y1, ez], [-ex, yr, 0]],
    [[ex, y1, -ez], [ex, y1, ez], [ex, yr, 0]],
    [[-ex, y1, -ez], [ex, y1, -ez], [ex, y1, ez], [-ex, y1, ez]],
  ], [0, y1 + rh / 3, 0], m, roof));
  if (chimney) {
    const cx = w * 0.25 * chimney, cz = d * 0.22, s = 0.0105 * unit, b = y1 + rh * 0.25, t = yr + 0.012 * unit;
    parts.push(solid([
      [[cx - s, b, cz - s], [cx + s, b, cz - s], [cx + s, t, cz - s], [cx - s, t, cz - s]],
      [[cx - s, b, cz + s], [cx + s, b, cz + s], [cx + s, t, cz + s], [cx - s, t, cz + s]],
      [[cx - s, b, cz - s], [cx - s, b, cz + s], [cx - s, t, cz + s], [cx - s, t, cz - s]],
      [[cx + s, b, cz - s], [cx + s, b, cz + s], [cx + s, t, cz + s], [cx + s, t, cz - s]],
      [[cx - s, t, cz - s], [cx + s, t, cz - s], [cx + s, t, cz + s], [cx - s, t, cz + s]],
    ], [cx, (b + t) / 2, cz], m, chimneyColor));
  }
  if (dots) {
    const s = 0.012 * unit;
    dots.forEach((color, i) => {
      const g = new THREE.OctahedronGeometry(s, 0);
      g.scale(1, 1.3, 1);
      g.translate((((i + 1) / (dots.length + 1)) * 2 - 1) * hx * 0.8, yr + s, 0);
      g.applyMatrix4(m);
      parts.push(part(g, color));
    });
  }
}

const ridgeDots = (kit, rand) => (kit.dots ? [pick(rand, kit.dots), pick(rand, kit.dots)] : null);

// Lays out a farm or village on the hill with its own random stream (so the island itself is unchanged by it).
// Returns the occupied circles ({ x, z, r }) the trees must keep clear of.
function settle(parts, ground, seed, { houses, barn }, kit) {
  const rand = rng(seed + 1000);
  const taken = [];
  const rotated = (x, z, angle, hx, hz) => [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz], [0, 0]].map(([lx, lz]) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    return [x + c * lx + s * lz, z - s * lx + c * lz];
  });
  // Finds a spot for a footprint of half-sizes (hx, hz): clear of earlier buildings, on the grass, not too steep.
  const spot = (hx, hz, maxSlope) => {
    const radius = Math.hypot(hx, hz) + 0.015;
    for (let attempt = 0; attempt < 80; attempt++) {
      const a = rand() * Math.PI * 2, rr = 0.06 + rand() * 0.42;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr, angle = rand() * Math.PI * 2;
      if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + radius + 0.02)) continue;
      const ys = rotated(x, z, angle, hx, hz).map(([px, pz]) => (Math.hypot(px, pz) < 0.6 ? ground(px, pz) : -Infinity));
      if (ys.some((y) => !Number.isFinite(y)) || Math.max(...ys) - Math.min(...ys) > maxSlope) continue;
      taken.push({ x, z, r: radius });
      return { x, z, angle, y0: Math.min(...ys) - 0.015, top: Math.max(...ys) };
    }
    return null;
  };
  const build = (w, d, wh, rh, wall, roof, chimney) => {
    const k = BUILDING_SCALE;
    w *= k; d *= k; wh *= k; rh *= k;
    const s = spot(w / 2, d / 2, 0.09);
    if (s) {
      house(parts, {
        x: s.x, z: s.z, angle: s.angle, w, d, y0: s.y0, y1: s.top + wh, rh, wall, roof, chimney,
        chimneyColor: kit.chimney, dots: ridgeDots(kit, rand),
      });
    }
  };
  if (barn) build(0.13, 0.08, 0.05, 0.045, kit.barn.wall, kit.barn.roof, 0);
  const count = houses[0] + Math.floor(rand() * (houses[1] - houses[0] + 1));
  for (let i = 0; i < count; i++) {
    build(0.07 + rand() * 0.03, 0.05 + rand() * 0.02, 0.035 + rand() * 0.01, 0.03 + rand() * 0.01,
      pick(rand, kit.walls), pick(rand, kit.roofs), rand() < 0.65 ? (rand() < 0.5 ? 1 : -1) : 0);
  }
  return taken;
}

// A hill's part: its own green, drying out towards the top.
function hillPart(geo, i, seed, kit) {
  const { color, from, to, most } = kit.hillTop;
  return tintByHeight(part(geo, kit.hillColor(i, seed)), color, (y) => most * THREE.MathUtils.smoothstep(y, from, to));
}

const TREE_SINK = 0.025; // a trunk's foot goes this deep, so its downhill side is not left hanging on a slope

// A small island: a beach, trees and either one broad hill or, with `twin`, a tall and a low one on a meadow.
// `settlement` ({ houses: [min, max], barn }) adds a farm or village; omitted, a wild one with only trees.
// props: false leaves out the trees (for far away; same layout otherwise).
export function islandGeometry(seed, kit, settlement = null, { props = true, twin = false } = {}) {
  const rand = rng(seed);
  const shape = coastline(rand, 0.6);
  const parts = [part(coastDisc([1, 0.08], [1.42, -0.05], shape, 0.03, 16, rand), kit.shore)];
  const hillY = 0.35 + rand() * 0.35;
  const hill = (radius, height, x, z, i) => {
    const g = new THREE.IcosahedronGeometry(1, 1);
    g.scale(radius, height, radius);
    g.translate(x, 0, z);
    return hillPart(followCoast(jitter(g, kit.hillJitter * radius, rand), shape), i, seed, kit);
  };
  const land = [];
  if (twin) {
    const a = rand() * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    land.push(part(coastDisc([0.88, 0.13], [0.99, 0.06], shape, 0.02, 16, rand), kit.lowland));
    land.push(hill(0.58, hillY + 0.1, c * 0.27, s * 0.27, 0), hill(0.4, hillY * 0.62 + 0.06, c * -0.44, s * -0.44, 1));
  } else land.push(hill(0.95, hillY, 0, 0, 0));
  parts.push(...land);
  const ground = surfaceHeight(mergeGeometries(land));
  const taken = settlement ? settle(parts, ground, seed, settlement, kit) : [];
  if (!props) return mergeGeometries(parts);
  const trees = 4 + Math.floor(rand() * 6);
  for (let i = 0; i < trees; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 0.65;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + 0.1)) continue;
    kit.smallTree(parts, x, ground(x, z) - TREE_SINK, z, rand);
  }
  return mergeGeometries(parts);
}

// Cast out through each island variant once, not every time a new tile appears.
// Islands sit one world unit below sea level (about 0.015 in local coordinates).
export function shoreProfile(geometry) {
  const radii = new Float32Array(256);
  const p = geometry.attributes.position;
  const ray = new THREE.Ray(new THREE.Vector3(0, 0.015, 0));
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), hit = new THREE.Vector3();
  // Merged island parts are non-indexed. Only triangles crossing sea level matter.
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    if (Math.min(a.y, b.y, c.y) > ray.origin.y || Math.max(a.y, b.y, c.y) < ray.origin.y) continue;
    for (let j = 0; j < radii.length; j++) {
      const angle = j * 2 * Math.PI / radii.length;
      ray.direction.set(Math.cos(angle), 0, Math.sin(angle));
      if (ray.intersectTriangle(a, b, c, false, hit)) radii[j] = Math.max(radii[j], hit.distanceTo(ray.origin));
    }
  }
  return { radii, min: Math.min(...radii), max: Math.max(...radii) };
}

// An irregular coastline: radius multiplier by angle. depth: how far its bays and points reach, 1 on big islands.
function coastline(rand, depth = 1) {
  const p = [rand() * 6, rand() * 6, rand() * 6];
  return (a) => 1 + depth * (0.16 * Math.sin(3 * a + p[0]) + 0.08 * Math.sin(5 * a + p[1]) + 0.05 * Math.sin(9 * a + p[2]));
}

function followCoast(geo, shape) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const f = shape(Math.atan2(p.getZ(i), p.getX(i)));
    p.setX(i, p.getX(i) * f);
    p.setZ(i, p.getZ(i) * f);
  }
  return geo;
}

// A flat-topped layer of land inside the coastline, sloping from its top edge down to its foot: [radius, height] each.
// A beach's foot lies under water, so the sand runs into the sea instead of ending in a step.
function coastDisc([topRadius, top], [footRadius, foot], shape, rough, sides, rand) {
  const g = new THREE.CylinderGeometry(topRadius, footRadius, top - foot, sides);
  g.translate(0, (top + foot) / 2, 0);
  return jitter(followCoast(g, shape), rough, rand);
}

// A big island: beach, lowland, rolling hills, 1-2 villages, forests in clusters.
// props: false leaves out the forests (for far away; same layout otherwise).
export function largeIslandGeometry(seed, kit, { props = true } = {}) {
  const rand = rng(seed);
  const shape = coastline(rand);
  const LOWLAND = 0.085;
  const lowland = part(coastDisc([0.87, LOWLAND], [0.95, 0.03], shape, 0.015, 28, rand), kit.lowland);
  const parts = [
    part(coastDisc([0.92, 0.055], [1.13, -0.03], shape, 0.015, 28, rand), kit.shore),
    lowland,
  ];
  const hills = [];
  const { count: [cMin, cMax], height: [hMin, hMax] } = kit.hills;
  const hillCount = cMin + Math.floor(rand() * (cMax - cMin + 1));
  for (let i = 0; i < hillCount; i++) {
    const a = rand() * Math.PI * 2;
    const d = rand() * 0.45 * shape(a);
    const r = 0.2 + rand() * 0.22;
    const top = (hMin + rand() * (hMax - hMin)) / BIG_H;
    const g = new THREE.IcosahedronGeometry(r, 1);
    g.scale(1, top / r, 1);
    g.translate(Math.cos(a) * d, LOWLAND * 0.5, Math.sin(a) * d);
    hills.push(hillPart(jitter(g, 0.03, rand), i + 1, seed, kit));
  }
  const hillGeo = mergeGeometries(hills);
  parts.push(hillGeo);
  const onHill = surfaceHeight(hillGeo), onLowland = surfaceHeight(lowland);
  const onLand = (x, z) => Math.hypot(x, z) < 0.84 * shape(Math.atan2(z, x));
  const ground = (x, z) => Math.max(onHill(x, z), onLand(x, z) ? onLowland(x, z) : -Infinity);
  const taken = [];
  const free = (x, z, r) => !taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + r);

  // Villages on the flat lowland.
  const villages = 1 + Math.floor(rand() * 2);
  for (let v = 0; v < villages; v++) {
    let centre = null;
    for (let attempt = 0; attempt < 60 && !centre; attempt++) {
      const a = rand() * Math.PI * 2, d = rand() * 0.6;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (onLand(x, z) && onHill(x, z) < LOWLAND && free(x, z, 0.12)) centre = { x, z };
    }
    if (!centre) continue;
    const houses = 3 + Math.floor(rand() * 4);
    for (let i = 0; i < houses; i++) {
      for (let attempt = 0; attempt < 30; attempt++) {
        const a = rand() * Math.PI * 2, d = 0.015 + rand() * 0.06;
        const x = centre.x + Math.cos(a) * d, z = centre.z + Math.sin(a) * d;
        const w = (5 + rand() * 3) / BIG_R, dd = (4 + rand() * 2) / BIG_R, r = Math.hypot(w, dd) / 2;
        if (!onLand(x, z) || onHill(x, z) > LOWLAND || !free(x, z, r + 0.006)) continue;
        taken.push({ x, z, r });
        house(parts, {
          x, z, angle: rand() * Math.PI * 2, w, d: dd, y0: LOWLAND - 0.012, y1: LOWLAND + (3.5 + rand()) / BIG_H,
          rh: (3 + rand()) / BIG_H, wall: pick(rand, kit.walls), roof: pick(rand, kit.roofs),
          chimney: rand() < 0.6 ? 1 : 0, chimneyColor: kit.chimney, unit: 0.375, dots: ridgeDots(kit, rand),
        });
        break;
      }
    }
  }

  if (!props) return mergeGeometries(parts);

  // Forest clusters plus scattered trees.
  const tree = (x, z) => {
    const y = ground(x, z);
    if (!Number.isFinite(y) || !free(x, z, 0.012)) return;
    kit.bigTree(parts, x, y, z, rand);
  };
  const forests = 2 + Math.floor(rand() * 3);
  for (let f = 0; f < forests; f++) {
    const a = rand() * Math.PI * 2, d = rand() * 0.6;
    const cx = Math.cos(a) * d, cz = Math.sin(a) * d;
    const n = 10 + Math.floor(rand() * 12);
    for (let i = 0; i < n; i++) {
      const ta = rand() * Math.PI * 2, td = Math.sqrt(rand()) * 0.13;
      tree(cx + Math.cos(ta) * td, cz + Math.sin(ta) * td);
    }
  }
  for (let i = 0; i < 18; i++) {
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * 0.8;
    tree(Math.cos(a) * d, Math.sin(a) * d);
  }
  return mergeGeometries(parts);
}
