// Remote tilt from the Magic Remote's gravity vector (m/s², device frame). Gravity is measured
// against the Earth, so roll and pitch never drift, unlike yaw from the gyroscope.
// Signs confirmed by flying on the G3 (2026-12-20): g.y grows as the tip rises, and g.x falls
// as the remote rolls right (clockwise, seen from behind), so roll right is atan2(-g.x, g.z).
export function tiltFromGravity(g) {
  const n = Math.hypot(g.x, g.y, g.z);
  if (n < 1) return null;
  return {
    pitchUp: Math.asin(Math.max(-1, Math.min(1, g.y / n))),
    rollRight: Math.atan2(-g.x, g.z),
  };
}

// Maps an angle (rad) to [-1, 1] with a dead zone around centre and full deflection at `full`.
export function axis(angle, deadZone, full) {
  const a = Math.abs(angle);
  if (a <= deadZone) return 0;
  return Math.sign(angle) * Math.min(1, (a - deadZone) / (full - deadZone));
}

// Arrow keys are all or nothing; this eases one towards full deflection so a tap is a nudge, not a snap.
// Seconds from centre to full, and from full back to centre (also used on the way through a reversal).
export const KEY_RAMP = { press: 0.35, release: 0.2 };

export function rampKey(current, target, dt) {
  const pressing = target !== 0 && current * target >= 0;
  const step = dt / (pressing ? KEY_RAMP.press : KEY_RAMP.release);
  return current + Math.max(-step, Math.min(step, target - current));
}
