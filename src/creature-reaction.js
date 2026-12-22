// How creatures answer the plane passing close: gulls scatter, smaller flocks swirl up, and both ease back to
// their idle paths once it has gone. Pure maths (no three.js, no DOM) so node --test covers it; birds.js and
// gulls.js keep one disturbance per flock and add the offsets to their idle poses. Allocation-free per frame:
// the offset functions write into the object they are given.
export const GULL_RADIUS = 90;
export const FLOCK_RADIUS = 45; // birds and butterflies
export const ATTACK = 0.35; // seconds from calm to fully disturbed
export const SETTLE = 2.5; // seconds from fully disturbed back to calm

export const createDisturbance = () => ({ level: 0, elapsed: 0 });

// Advances disturbance `d` for a plane `distance` away: full inside half the radius, fading to nothing at its
// edge. The level rises quickly and falls slowly. Returns false once calm, with `d` back to its initial state.
export function disturb(d, dt, distance, radius) {
  const target = distance < radius ? Math.min(1, (radius - distance) / (radius * 0.5)) : 0;
  if (target > d.level) d.level = Math.min(target, d.level + dt / ATTACK);
  else d.level = Math.max(target, d.level - dt / SETTLE);
  d.elapsed = d.level > 0 ? d.elapsed + dt : 0;
  return d.level > 0;
}

// Eased at both ends, so offsets neither start nor stop with a jerk.
const ease = (level) => level * level * (3 - 2 * level);

// A stable value in [0, 1) per creature seed and channel.
const vary = (seed, channel) => {
  const v = Math.sin(seed * 12.9898 + channel * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

// (awayX, awayZ): unit direction from the plane to the flock. heading follows three's yaw: 0 faces -Z.
// Each gull breaks away on its own line within about 60 degrees of that, and climbs.
export function scatterOffset(out, level, elapsed, seed, awayX, awayZ) {
  const w = ease(level);
  const spread = (vary(seed, 1) - 0.5) * 2.2;
  const c = Math.cos(spread), s = Math.sin(spread);
  const dx = awayX * c - awayZ * s, dz = awayX * s + awayZ * c;
  const reach = w * (24 + 20 * vary(seed, 2));
  out.x = dx * reach;
  out.z = dz * reach;
  out.y = w * (8 + 12 * vary(seed, 3) + 1.5 * Math.sin(elapsed * 7 + seed));
  out.heading = Math.atan2(-dx, -dz);
  out.weight = w;
  return out;
}

// Every creature spirals the same way round its own place (read together: a vortex), lifted and nudged away
// from the plane; yaw and roll are biases on top of the idle attitude.
export function swirlOffset(out, level, elapsed, seed, awayX, awayZ) {
  const w = ease(level);
  const a = vary(seed, 1) * Math.PI * 2 + elapsed * (3.5 + 1.5 * vary(seed, 2));
  const r = w * (6 + 7 * vary(seed, 3));
  out.x = Math.cos(a) * r + awayX * w * 8;
  out.z = Math.sin(a) * r + awayZ * w * 8;
  out.y = w * (6 + 10 * vary(seed, 4) + 2 * Math.sin(a * 0.5));
  out.yaw = w * 1.1 * Math.sin(elapsed * 5 + seed);
  out.roll = w * 0.6;
  return out;
}
