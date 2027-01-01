// Waking the Magic Remote takes a shake, and the pitch it is held at becomes level flight. This tells when the
// hand is steady enough after the shake to take that reading. Times in ms, pitch in radians. Pure (no DOM).
export const SETTLE = { steady: 400, range: (5 * Math.PI) / 180, limit: 1500 };

export const createSettle = () => ({ wokeAt: null, steadyAt: 0, lo: 0, hi: 0 });

// One frame. True once the pitch has stayed within `range` for `steady`, or `limit` after the first reading.
export function stepSettle(s, fresh, pitch, now) {
  if (!fresh) {
    s.wokeAt = null;
    return false;
  }
  const woke = s.wokeAt === null;
  if (woke) s.wokeAt = now;
  s.lo = Math.min(s.lo, pitch);
  s.hi = Math.max(s.hi, pitch);
  if (woke || s.hi - s.lo > SETTLE.range) {
    s.steadyAt = now;
    s.lo = s.hi = pitch;
  }
  return now - s.steadyAt >= SETTLE.steady || now - s.wokeAt >= SETTLE.limit;
}
