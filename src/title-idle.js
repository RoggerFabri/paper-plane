// The title screen's predefined flight: two zero-mean sine banks weave the plane left and
// right forever (the old constant bank spun it in one circle), with a small pitch bob.
// Pure and time-driven, so node --test can pin smoothness and the absence of drift.
export function idleControls(t) {
  const bank = 0.34 * Math.sin(0.5 * t) + 0.12 * Math.sin(0.9 * t + 1.7);
  const pitch = 0.06 * Math.sin(0.5 * t + 0.6);
  return { bank, pitch, throttle: 0.35 };
}