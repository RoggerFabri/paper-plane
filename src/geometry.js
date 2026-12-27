// Shared low-poly building blocks: seeded randomness and flat-coloured parts that merge into one geometry.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
export const hash2 = (x, z, salt) => (Math.imul(x, 73856093) ^ Math.imul(z, 19349663) ^ Math.imul(salt, 83492791)) >>> 0;
export const pick = (rand, list) => list[Math.floor(rand() * list.length)];

// Moves every vertex by a random offset, the same one for vertices that share a position, so faces stay closed.
export function jitter(geo, amount, rand) {
  const p = geo.attributes.position;
  const offsets = new Map(); // by coordinates as printed
  const spots = new Map(); // by place: a cylinder's seam prints as 0.000 on one side and -0.000 on the other
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let o = offsets.get(key);
    if (!o) {
      // Drawn even when the spot already has an offset: skipping it would move everything placed later from `rand`.
      const drawn = [(rand() - 0.5) * amount, (rand() - 0.5) * amount, (rand() - 0.5) * amount];
      const spot = key.replaceAll('-0.000', '0.000');
      if (!spots.has(spot)) spots.set(spot, drawn);
      o = spots.get(spot);
      offsets.set(key, o);
    }
    p.setXYZ(i, p.getX(i) + o[0], p.getY(i) + o[1], p.getZ(i) + o[2]);
  }
  return geo;
}

// Prepares a part for merging: non-indexed, one flat colour, only position/normal/color/sway/glow.
// sway: how far (unit space) a vertex moves in the wind; 0 unless the part was given one (see swayable in scenes.js).
// glow: how much the vertex glows warm at night; 0 unless the part was given one (see glowing below).
export function part(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const count = g.attributes.position.count;
  const c = new THREE.Color(color);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < colors.length; i += 3) { colors[i] = c.r; colors[i + 1] = c.g; colors[i + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (!g.attributes.sway) g.setAttribute('sway', new THREE.BufferAttribute(new Float32Array(count), 1));
  if (!g.attributes.glow) g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(count), 1));
  g.computeVertexNormals();
  return g;
}

// Marks every vertex of a part as a window that glows at night (see the land material in world.js).
export function glowing(geo) {
  geo.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(1), 1));
  return geo;
}

// Height of a (non-indexed) surface at (x, z), read from its own triangles; -Infinity where it has none.
export function surfaceHeight(geo) {
  const p = geo.attributes.position.array;
  return (x, z) => {
    let best = -Infinity;
    for (let i = 0; i < p.length; i += 9) {
      const ax = p[i], az = p[i + 2], bx = p[i + 3], bz = p[i + 5], cx = p[i + 6], cz = p[i + 8];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
      const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      const w = 1 - u - v;
      if (u < 0 || v < 0 || w < 0) continue;
      best = Math.max(best, u * p[i + 1] + v * p[i + 4] + w * p[i + 7]);
    }
    return best;
  };
}

// A closed-ish flat-shaded solid from triangles/quads (arrays of [x, y, z]); every face is wound away from `centre`.
export function solid(faces, centre, matrix, color) {
  const out = [];
  const push = (a, b, c) => {
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const dx = (a[0] + b[0] + c[0]) / 3 - centre[0];
    const dy = (a[1] + b[1] + c[1]) / 3 - centre[1];
    const dz = (a[2] + b[2] + c[2]) / 3 - centre[2];
    if (nx * dx + ny * dy + nz * dz < 0) [b, c] = [c, b];
    out.push(...a, ...b, ...c);
  };
  for (const f of faces) {
    push(f[0], f[1], f[2]);
    if (f.length === 4) push(f[0], f[2], f[3]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(out), 3));
  g.applyMatrix4(matrix);
  return part(g, color);
}

// Baked ambient occlusion: the share of its colour a vertex at height y keeps, `floor` at `base` and below and
// all of it from `base + reach` up.
export function aoFactor(y, base, reach, floor) {
  const t = Math.max(0, Math.min(1, (y - base) / reach));
  return floor + (1 - floor) * t * t * (3 - 2 * t);
}

// Multiplies every vertex colour by factor(y).
export function shadeByHeight(geo, factor) {
  const pos = geo.attributes.position;
  const col = geo.attributes.color;
  for (let i = 0; i < pos.count; i++) {
    const s = factor(pos.getY(i));
    col.setXYZ(i, col.getX(i) * s, col.getY(i) * s, col.getZ(i) * s);
  }
  return geo;
}

// Blends every vertex colour towards `color` by amount(y), 0 to 1.
export function tintByHeight(geo, color, amount) {
  const pos = geo.attributes.position;
  const col = geo.attributes.color;
  const c = new THREE.Color(color);
  for (let i = 0; i < pos.count; i++) {
    const k = amount(pos.getY(i));
    col.setXYZ(i, col.getX(i) + (c.r - col.getX(i)) * k, col.getY(i) + (c.g - col.getY(i)) * k, col.getZ(i) + (c.b - col.getZ(i)) * k);
  }
  return geo;
}

// Puffs of jittered icosahedra arranged as a cumulus: a domed middle, a level base line,
// and a baked top-lit gradient so the flat facets still read as volume. `colors` are picked
// per puff. detail 1 is 80 triangles a puff, detail 0 (for far clouds) 20; each puff draws
// from its own random stream so both details agree on sizes, places and colours.
export function cloudGeometry(seed, { colors, puffs: [min, max] }, detail = 1) {
  const rand = rng(seed);
  const parts = [];
  const puffs = min + Math.floor(rand() * (max - min + 1));
  for (let i = 0; i < puffs; i++) {
    const u = puffs > 1 ? i / (puffs - 1) : 0.5;
    const bulge = Math.sin(Math.PI * u);
    const r = (0.5 + 0.5 * bulge) * (0.55 + rand() * 0.45);
    const g = new THREE.IcosahedronGeometry(r, detail);
    // y at 55% of the radius keeps every puff's base near one line while the
    // bulge domes the middle up; x walks across the cluster.
    g.translate((u - 0.5) * 3.4 + (rand() - 0.5) * 0.7, 0.55 * r + 0.25 * bulge, (rand() - 0.5) * 1.1);
    parts.push(part(jitter(g, 0.08, rng(seed + 1 + i * 7919)), colors.length > 1 ? pick(rand, colors) : colors[0]));
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of parts) {
    const pos = p.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v);
      if (y < lo) lo = y;
      if (y > hi) hi = y;
    }
  }
  const span = hi - lo || 1;
  for (const p of parts) shadeByHeight(p, (y) => 0.78 + 0.22 * ((y - lo) / span));
  return mergeGeometries(parts);
}
