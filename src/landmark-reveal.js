// Quiet name reveals (Deep Space): which landmark counts as "found" right now.
//
// Pure maths over plain {x, y, z} objects so node --test can cover it; the DOM
// layer in main.js only reads `shown`. One hysteresis rule for both trigger
// kinds: the trigger must hold for ENTER_DELAY seconds before a name appears,
// and leaving the trigger resets the clock at once — no edge flicker, no max
// hold, no re-arm timer.
//
// 'view'  — in view when the body's direction is within `cone` degrees of the
//           camera's look direction. The direction is the def's `dir` when the
//           body is backdrop art pinned to the camera (translation only, never
//           rotated, so its direction never changes); otherwise it is computed
//           each frame from the world `pos` (camera to body).
// 'near'  — in view when the camera is within `dist` units of the body.
export const ENTER_DELAY = 0.7; // seconds the trigger must hold before a name appears
const DEFAULT_CONE = 34; // degrees, half-angle of the view trigger
const DEFAULT_DIST = 400; // units, proximity trigger fallback

const toVec = (a) => (Array.isArray(a) ? { x: a[0], y: a[1], z: a[2] } : a);
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const len = (a) => Math.hypot(a.x, a.y, a.z);
const norm = (a) => {
  const l = len(a);
  return l > 0 ? { x: a.x / l, y: a.y / l, z: a.z / l } : null;
};
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

// defs: [{ name, kind: 'view'|'near', dir?, pos?, cone?, dist? }] -> mutable reveal states.
export function createReveals(defs) {
  return defs.map((d) => ({
    name: d.name,
    kind: d.kind,
    dir: d.dir ? norm(toVec(d.dir)) : null,
    pos: d.pos ? toVec(d.pos) : null,
    cone: ((d.cone ?? DEFAULT_CONE) * Math.PI) / 180,
    dist: d.dist ?? DEFAULT_DIST,
    shown: false,
    t: 0,
  }));
}

// Advances every reveal by dt seconds for the camera state { pos, lookDir }; mutates and returns `reveals`.
export function updateReveals(reveals, dt, cam) {
  for (const r of reveals) {
    let inView;
    if (r.kind === 'near') {
      inView = !!r.pos && len(sub(r.pos, cam.pos)) < r.dist;
    } else {
      const dir = r.dir ?? (r.pos ? norm(sub(r.pos, cam.pos)) : null);
      const look = norm(cam.lookDir);
      inView = !!dir && !!look && dot(dir, look) >= Math.cos(r.cone);
    }
    r.t = inView ? r.t + dt : 0;
    r.shown = inView && r.t >= ENTER_DELAY;
  }
  return reveals;
}