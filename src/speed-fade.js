// When the speed bar is bright: while the speed is clearly changing, plus a short hold, then dim.
// Pure and stepped by the simulation's own dt, so node --test can pin it and frame jitter cannot wake it.
export const SPEED_FADE = {
  // units/s². The glide closes on its cruise speed exponentially, so its last few units crawl in for
  // seconds: a much lower threshold keeps the bar bright through a tail nobody can see on the bar.
  activeRate: 1.5,
  hold: 1.5, // s
  dim: 0.35,
};

export function createSpeedFade(speed) {
  return { speed, hold: 0 };
}

// Advances the fade state s by one frame and returns the wanted opacity.
export function stepSpeedFade(s, speed, dt) {
  if (Math.abs(speed - s.speed) > SPEED_FADE.activeRate * dt) s.hold = SPEED_FADE.hold;
  else s.hold = Math.max(0, s.hold - dt);
  s.speed = speed;
  return s.hold > 0 ? 1 : SPEED_FADE.dim;
}
