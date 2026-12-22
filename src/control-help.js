// Control help copy per device, derived from what input.js actually wires:
// Magic Remote motion over the Luna bus (TV), touch drag, phone tilt (gyro.js,
// permission-gated on iOS), mouse/arrow keys on desktop. The remote wins every
// other signal — gyro.js is never started on a TV — so when it is present its
// tilt/wheel/OK/Back copy is the one that matches the hardware. Touch copy never
// promises pause or re-centre: without the remote there is no OK or Back button.
// The copy itself lives in strings.js; controlCopy returns it in the asked language (English by default).
import { t } from './strings.js';

function copyKey({ remote = false, touch = false, tilt = false, tiltAvailable = false }) {
  if (remote) return 'help.remote';
  if (!touch) return 'help.mouse';
  // Tilt steering once enabled; the permission-denied and not-yet-enabled cases keep drag.
  if (tilt) return 'help.tilt';
  return tiltAvailable ? 'help.dragTilt' : 'help.drag';
}

export function controlCopy(flags = {}, lang) {
  const key = copyKey(flags);
  return { help: t(lang, key), start: t(lang, `${key}Start`) };
}
