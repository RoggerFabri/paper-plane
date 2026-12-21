// Deep Space contact handling: keeps the plane off the space bodies without any
// crash, damage, reset or camera shake. Pure math on the flight state (no three.js)
// so it can be unit-tested; the app calls it right after stepFlight while the
// space scene is live. Nothing here is global collision math: it only ever looks
// at the bodies of the current scene.
import { FLIGHT } from './flight.js';

const PLANE_PAD = 2;    // cushion around the hull: bodies keep at least this much room
const NUDGE_RATE = 2;   // rad/s cap on the escape bias, for heading and pitch alike
const MAX_STEP = 3.5;   // furthest the plane can travel in one frame (maxSpeed * max dt)
const TAU = Math.PI * 2;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// s: { x, y, z, heading, pitch, bank, speed } from createFlightState;
// bodies: [{ x, y, z, radius }]; dt in seconds (the app caps it at .05).
// Returns true when the plane was within a body's padded sphere this frame.
export function nudgeOffSpaceBodies(s, bodies, dt) {
  let touched = false;
  // Room the plane can cover this frame, so a fast step can never skip the check.
  const sweep = Math.min(s.speed * dt, MAX_STEP);
  const cp = Math.cos(s.pitch), sp = Math.sin(s.pitch);
  for (const b of bodies) {
    const shell = b.radius + PLANE_PAD;
    const dx = s.x - b.x, dy = s.y - b.y, dz = s.z - b.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    const reach = shell + sweep;
    if (distSq >= reach * reach) continue;
    touched = true;
    const dist = Math.sqrt(distSq);
    let nx, ny, nz;
    if (dist > 1e-6) {
      nx = dx / dist; ny = dy / dist; nz = dz / dist;
    } else {
      // Dead centre: retreat along the nose-to-tail line so the escape stays deterministic.
      nx = Math.sin(s.heading) * cp; ny = -sp; nz = Math.cos(s.heading) * cp;
    }
    // Small push-out: just back onto the padded surface, never further. Bodies live well
    // inside the flight envelope, so this never leaves it.
    if (dist < shell) {
      s.x = b.x + nx * shell; s.y = b.y + ny * shell; s.z = b.z + nz * shell;
    }
    // Velocity already outward or across (dot >= 0): the plane is leaving or grazing —
    // let it fly straight instead of steering it back toward the surface.
    const vx = -Math.sin(s.heading) * cp, vy = sp, vz = -Math.cos(s.heading) * cp;
    const dot = vx * nx + vy * ny + vz * nz;
    if (dot >= 0) continue;
    // Coming in: keep the velocity's tangent and bias heading/pitch toward it at a
    // bounded rate — a head-on curves around, a deep hit gets a deterministic tangent.
    let tx = vx - dot * nx, ty = vy - dot * ny, tz = vz - dot * nz;
    let tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
    if (tl < 1e-4) {
      // Head-on: any tangent leaves the body; take a deterministic one across the normal.
      tx = -nz; ty = 0; tz = nx; // normal x up
      tl = Math.sqrt(tx * tx + tz * tz);
      if (tl < 1e-4) { tx = 0; ty = nz; tz = -ny; tl = Math.sqrt(ty * ty + tz * tz); } // normal near vertical: normal x right
    }
    tx /= tl; ty /= tl; tz /= tl;
    // A near-vertical tangent on the side of a body is unreachable: the pitch limit
    // cancels the climb and the plane clings to the shell (a head-on under nose-up
    // input lands here). Turn sideways around the body instead — the tangent across
    // the normal is deterministic and always escapes. Near the poles the horizontal
    // normal is weak and climbing over the top stays the right answer.
    if (Math.abs(ty) >= 0.7 && nx * nx + nz * nz >= 0.5) {
      tx = -nz; ty = 0; tz = nx;
      const al = Math.sqrt(tx * tx + tz * tz); // >= ~0.7 here, never degenerate
      tx /= al; tz /= al;
    }
    const targetPitch = clamp(Math.asin(clamp(ty, -1, 1)), -FLIGHT.maxPitch, FLIGHT.maxPitch);
    const targetHeading = Math.atan2(-tx, -tz);
    const maxTurn = NUDGE_RATE * dt;
    let dh = targetHeading - s.heading;
    dh = ((dh + Math.PI) % TAU + TAU) % TAU - Math.PI; // shortest way round
    s.heading += clamp(dh, -maxTurn, maxTurn);
    s.pitch += clamp(targetPitch - s.pitch, -maxTurn, maxTurn);
  }
  return touched;
}