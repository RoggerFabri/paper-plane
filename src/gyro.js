// Phone steering: DeviceOrientation beta/gamma, which are gravity-derived so they
// never drift (unlike yaw from the gyroscope), calibrated to however the phone is
// held when tilt is enabled. Screen orientation swaps which axis steers pitch and
// which steers roll. Never started on the TV: callers gate it on DeviceOrientation
// existing and webOS not, so the Magic Remote path is untouched there.
const DEG = Math.PI / 180;

// beta/gamma deltas in radians for a viewport rotated `angle` degrees from portrait.
// Quarter turns: 0 portrait, 90/270 landscape, 180 upside down. The landscape roll
// signs are a convention to confirm on a real phone; flipping one is a one-line fix.
export function tiltFromOrientation(o, neutral, angle) {
  const db = (o.beta - neutral.beta) * DEG;
  const dg = (o.gamma - neutral.gamma) * DEG;
  const q = (((Math.round(angle / 90) % 4) + 4) % 4);
  switch (q) {
    case 1: return { pitch: dg, roll: -db };
    case 2: return { pitch: -db, roll: -dg };
    case 3: return { pitch: dg, roll: db };
    default: return { pitch: db, roll: dg };
  }
}

export class PhoneMotion {
  constructor(onReading) {
    this.onReading = onReading;
    this.available = typeof DeviceOrientationEvent !== 'undefined';
    this.active = false;
    this.neutral = null;
    this.lastAt = 0;
    this.handler = (e) => this.onOrientation(e);
  }

  // iOS only grants motion after a permission call from a user gesture.
  static needsPermission() {
    return typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function';
  }

  async enable() {
    if (PhoneMotion.needsPermission()) {
      const state = await DeviceMotionEvent.requestPermission();
      if (state !== 'granted') return false;
    }
    if (this.active) return true;
    addEventListener('deviceorientation', this.handler);
    this.active = true;
    this.neutral = null; // the first reading calibrates the current hold
    return true;
  }

  stop() {
    if (!this.active) return;
    removeEventListener('deviceorientation', this.handler);
    this.active = false;
  }

  onOrientation(e) {
    if (e.beta === null || e.gamma === null) return;
    const angle = screen.orientation ? screen.orientation.angle : 0;
    this.consume({ beta: e.beta, gamma: e.gamma }, angle);
  }

  consume(o, angle) {
    if (!this.neutral) this.neutral = { beta: o.beta, gamma: o.gamma };
    this.lastAt = performance.now();
    this.onReading(tiltFromOrientation(o, this.neutral, angle));
  }

  recalibrate() {
    this.neutral = null;
  }

  fresh(now, maxAgeMs = 300) {
    return this.lastAt > 0 && now - this.lastAt < maxAgeMs;
  }
}