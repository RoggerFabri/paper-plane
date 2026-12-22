// The menu's Time button cycles a scene's time modes. Scenes without `times` (Islands) run the shared
// TIME_MODES: running modes keep the day-night clock moving at their day length; fixed modes freeze it
// (dayLength Infinity) at their phase. Scenes with `times` (Candy Kingdom) only offer those presets —
// the clock never runs there — and the first preset is the default. The first mode is also the fallback
// for an unknown or missing stored choice, and the cycle wraps around.
import { t } from './strings.js';

const NOON = { id: 'noon', labelKey: 'time.noon', dayLength: Infinity, phase: 0.25 };
const SUNSET = { id: 'sunset', labelKey: 'time.sunset', dayLength: Infinity, phase: 0.49 };
export const DAYLIGHT_TIMES = [NOON, SUNSET];

const TIME_MODES = [
  { id: '10min', labelKey: 'time.10min', dayLength: 600 },
  { id: '30min', labelKey: 'time.30min', dayLength: 1800 },
  SUNSET,
  NOON,
  { id: 'night', labelKey: 'time.night', dayLength: Infinity, phase: 0.75 },
];

// The modes a scene's Time button cycles: the scene's own presets when it defines them, else the shared list.
const sceneTimeModes = (scene) => scene.times ?? TIME_MODES;

export function timeMode(scene, id) {
  const modes = sceneTimeModes(scene);
  return modes.find((m) => m.id === id) ?? modes[0];
}

// Next mode in the cycle; from no mode (a custom ?day length) it starts at the first.
export function nextTimeMode(scene, id) {
  const modes = sceneTimeModes(scene);
  const i = modes.findIndex((mode) => mode.id === id);
  return modes[(i + 1) % modes.length];
}

// The clock a launch starts with. A custom day length overrides the stored mode for this launch only;
// a phase param sets the initial phase either way. Neither override is stored. A presets-only scene
// (Candy) never starts its clock: the day override is rejected there, the phase picks a preset only on
// an exact match, and anything else — an old Night, a custom hour — falls back to the stored preset.
export function launchClock(scene, storedId, day, phase) {
  if (scene.times) {
    const preset = phase != null ? scene.times.find((m) => m.phase === phase) : undefined;
    const mode = preset ?? timeMode(scene, storedId);
    return { modeId: mode.id, dayLength: Infinity, phase: mode.phase };
  }
  if (day != null) return { modeId: null, dayLength: day, phase };
  const stored = timeMode(scene, storedId);
  // A debug phase is a starting point, not a new fixed hour labelled with the old one.
  const mode = phase != null && stored.phase != null ? sceneTimeModes(scene)[0] : stored;
  return { modeId: mode.id, dayLength: mode.dayLength, phase: phase ?? mode.phase };
}

export const timeLabel = (scene, modeId, dayLength, lang) =>
  (modeId == null
    ? t(lang, 'time.fallback', { s: dayLength })
    : `${t(lang, 'time.label')}: ${t(lang, timeMode(scene, modeId).labelKey)}`);

// Puts a mode on a live world: fixed modes jump to their phase and refresh the sky at once; running modes
// keep the current phase and only change the day length. Nothing is recreated and no animation freezes.
export function applyTimeMode(world, mode) {
  world.dayLength = mode.dayLength;
  if (mode.phase != null) {
    world.phase = mode.phase;
    world.applyTimeOfDay();
  }
}