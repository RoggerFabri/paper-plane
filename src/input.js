// One input layer for every controller: Magic Remote motion on the TV, mouse or arrow keys on a laptop.
// Outputs bank/pitch in [-1, 1] (right / nose up positive) and throttle in [0, 1].
import { MotionSensor } from './remote.js';
import { PhoneMotion } from './gyro.js';
import { tiltFromGravity, axis, rampKey } from './tilt.js';

const DEG = Math.PI / 180;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class Input {
  constructor({ invertPitch = false } = {}) {
    this.invertPitch = invertPitch;
    this.bank = 0;
    this.pitch = 0;
    this.throttle = 0.4;
    this.source = 'none';
    this.stalled = false;
    this.neutralPitch = 0;
    this.tilt = null;
    this.keys = new Set();
    this.keyBank = 0; // eased arrow-key deflection, see rampKey
    this.keyPitch = 0;
    this.updatedAt = null;
    this.pointer = null;
    this.handlers = { ok: [], back: [] };
    this.okAt = 0;
    this.motion = new MotionSensor((r) => { this.tilt = tiltFromGravity(r.gravity) ?? this.tilt; });
    this.gyro = new PhoneMotion((r) => { this.tilt = { pitchUp: r.pitch, rollRight: r.roll }; });

    addEventListener('keydown', (e) => this.onKey(e, true));
    addEventListener('keyup', (e) => this.onKey(e, false));
    addEventListener('mousemove', (e) => {
      this.pointer = { x: (e.clientX / innerWidth) * 2 - 1, y: (e.clientY / innerHeight) * 2 - 1 };
    });
    // In pointer mode the remote's OK button arrives as a click, otherwise as Enter (keyCode 13).
    addEventListener('mousedown', (e) => {
      if (e.button === 0 && !e.target.closest('button')) this.fire('ok');
    });
    addEventListener('wheel', (e) => { this.throttle = clamp(this.throttle - e.deltaY * 0.0015, 0, 1); }, { passive: true });
    // Touch drag steers where there is no gyroscope or permission was denied.
    const touchSteer = (e) => {
      const t = e.touches[0];
      if (t) this.pointer = { x: (t.clientX / innerWidth) * 2 - 1, y: (t.clientY / innerHeight) * 2 - 1 };
    };
    addEventListener('touchstart', touchSteer, { passive: true });
    addEventListener('touchmove', touchSteer, { passive: true });
  }

  on(event, fn) { this.handlers[event].push(fn); }

  fire(event) {
    if (event === 'ok') {
      const now = performance.now();
      if (now - this.okAt < 300) return;
      this.okAt = now;
    }
    for (const fn of this.handlers[event]) fn();
  }

  onKey(e, down) {
    if (down && (e.keyCode === 461 || e.key === 'Escape' || e.key === 'Backspace')) {
      e.preventDefault();
      if (!e.repeat) this.fire('back'); // a held key must not walk on through the menus
      return;
    }
    if (down && (e.keyCode === 13 || e.key === ' ')) {
      e.preventDefault();
      if (!e.repeat) this.fire('ok');
      return;
    }
    if (down) this.keys.add(e.key);
    else this.keys.delete(e.key);
  }

  // Whether the Magic Remote is sending readings: only in pointer mode, which a shake switches on.
  remoteAwake(now) { return this.motion.fresh(now) && !!this.tilt; }

  recentre() {
    if (this.tilt) this.neutralPitch = this.tilt.pitchUp;
    if (this.gyro.active) this.gyro.recalibrate();
  }

  update(now) {
    const k = this.keys;
    const dt = Math.min(0.05, (now - (this.updatedAt ?? now)) / 1000);
    this.updatedAt = now;
    this.keyBank = rampKey(this.keyBank, (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0), dt);
    this.keyPitch = rampKey(this.keyPitch, (k.has('ArrowUp') ? 1 : 0) - (k.has('ArrowDown') ? 1 : 0), dt);
    let bank = 0;
    let pitch = 0;
    this.stalled = false;
    if (this.remoteAwake(now)) {
      this.source = 'remote';
      bank = axis(this.tilt.rollRight, 3 * DEG, 40 * DEG);
      pitch = axis(this.tilt.pitchUp - this.neutralPitch, 3 * DEG, 30 * DEG);
    } else if (this.gyro.fresh(now) && this.tilt) {
      this.source = 'phone';
      bank = axis(this.tilt.rollRight, 3 * DEG, 40 * DEG);
      pitch = axis(this.tilt.pitchUp, 3 * DEG, 30 * DEG);
    } else if (this.keyBank || this.keyPitch) {
      this.source = 'keys';
      bank = this.keyBank;
      pitch = this.keyPitch;
    } else if (this.motion.available) {
      // No fresh readings: the pointer hid. Level out until the remote moves again.
      this.source = 'remote';
      this.stalled = this.motion.lastAt > 0;
    } else if (this.pointer) {
      this.source = 'mouse';
      bank = axis(this.pointer.x, 0.05, 0.8);
      pitch = axis(-this.pointer.y, 0.05, 0.8);
    }
    if (this.invertPitch) pitch = -pitch;
    this.bank = bank;
    this.pitch = pitch;
  }
}
