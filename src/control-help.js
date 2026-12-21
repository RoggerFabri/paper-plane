// Control help copy per device, derived from what input.js actually wires:
// Magic Remote motion over the Luna bus (TV), touch drag, phone tilt (gyro.js,
// permission-gated on iOS), mouse/arrow keys on desktop. The remote wins every
// other signal — gyro.js is never started on a TV — so when it is present its
// tilt/wheel/OK/Back copy is the one that matches the hardware. Touch copy never
// promises pause or re-centre: without the remote there is no OK or Back button.
// controlCopy returns the shared presets below; callers read them, never mutate.

const REMOTE = {
  help: 'Tilt the remote: roll to turn, tip up or down to climb or dive · Wheel: speed · OK: re-centre · Back: pause',
  start: 'Centred: hold the remote like this to fly level'
};
const DESKTOP = {
  help: 'Steer with the mouse or arrow keys · Scroll: speed · Esc: pause',
  start: 'Steer with the mouse or the arrow keys'
};
// Tilt steering once enabled; the permission-denied and not-yet-enabled cases keep drag.
const TOUCH_TILT = {
  help: 'Tilt to steer: roll to turn, tip up or down to climb or dive',
  start: 'Tilt to fly — hold the phone comfortably'
};
const TOUCH_DRAG_TILT = {
  help: 'Drag to steer · Enable tilt in the menu to fly by tilting',
  start: 'Drag to steer the plane'
};
const TOUCH_DRAG = {
  help: 'Drag anywhere to steer the plane',
  start: 'Drag to steer the plane'
};

export function controlCopy({ remote = false, touch = false, tilt = false, tiltAvailable = false } = {}) {
  if (remote) return REMOTE;
  if (touch) {
    if (tilt) return TOUCH_TILT;
    if (tiltAvailable) return TOUCH_DRAG_TILT;
    return TOUCH_DRAG;
  }
  return DESKTOP;
}
