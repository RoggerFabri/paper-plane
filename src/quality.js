// The graphics quality setting: the levels, what each one trades, and how the choice is stored.
// Pure (no DOM, no three.js); the app owns applying it to the renderer and the worlds.
export const QUALITY_LEVELS = ['low', 'medium', 'high'];

const KEY = 'quality';

// pixelRatio: renderer resolution (High follows the screen, see highPixelRatio). lodMul: scales the ring at which
// tiles switch to their far variants, and below 1 also the distance at which clouds do.
// density: share of each crowd that is drawn.
const EFFECTS = {
  low: { pixelRatio: 0.75, lodMul: 0.6, density: 0.5 },
  medium: { pixelRatio: 1, lodMul: 1, density: 1 },
  high: { pixelRatio: 1, lodMul: 1.4, density: 1 },
};

// A device with at most this much memory (GB, as navigator.deviceMemory rounds it) is too weak for extra pixels.
const WEAK_MEMORY = 4;

// High renders the screen's own pixels, up to 2 per CSS pixel; a TV (fill-rate bound) and a weak device stay at 1.
// device: { devicePixelRatio, deviceMemory, tv }. A browser that does not report memory is not counted as weak.
export function highPixelRatio({ devicePixelRatio = 1, deviceMemory, tv = false }) {
  if (tv || deviceMemory <= WEAK_MEMORY) return 1;
  return Math.max(1, Math.min(devicePixelRatio, 2));
}

// The effects of a level on this device (see highPixelRatio for what `device` holds).
export function levelEffects(level, device = {}) {
  const effects = EFFECTS[level];
  return level === 'high' ? { ...effects, pixelRatio: highPixelRatio(device) } : effects;
}

// storage: { getItem }. Anything but a known level (missing, or written by some other build) gives fallback.
export function loadQuality(storage, fallback = 'medium') {
  const stored = storage.getItem(KEY);
  return QUALITY_LEVELS.includes(stored) ? stored : fallback;
}

// storage: { setItem }.
export function saveQuality(storage, level) {
  storage.setItem(KEY, level);
}
