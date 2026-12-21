# Deep Space landmark reveals — design

Date: 2026-12-21. Scope decided with Rogger: **Deep Space only** (issue #4 stays open for Islands/Candy landmarks).
Approved in conversation the same day via an animated mockup (`.scratchpad/` spike, throwaway): "screen labels look good, implement all the way, deep space only".

## Intent and why

Issue #4: calm discovery — fly the neighbourhood and a body's name appears quietly for a moment, then fades.
No score, no grind: the name is a gift, not a mechanic. Deep Space is the scene whose landmarks already exist
as art (Sun, eight planets, a cratered Moon, a satellite), so it ships first.

## Goals

- Each named body reveals its name beside it on screen while the body is in view (Sun, eight planets, satellite)
  or while the plane is near it (Moon).
- The name fades in after the body has been in view for a beat, holds while it stays in view, fades out when it
  leaves. Labels sit at the body's projected screen position, not in the bottom toast.
- Trigger logic is a pure module covered by `node --test`; the DOM layer is verified in the headless browser.
- Zen Mode keeps the names (they are ambience, not ring mechanics — my call).

## Non-goals

- Landmarks for Islands/Candy (lighthouse, castle, waterfall): issue #4 stays open; the label/trigger engine
  should drop into those scenes later without rework.
- Asteroid Belt naming (a region, not a landmark), sound on reveal, hiding names in Zen Mode, new dependencies.

## Constraints

- Perf budget: ~1,000 draw calls / 80k triangles, fill-rate bound. Labels are DOM + CSS opacity only — no
  shader, no fullscreen work, no per-frame allocations beyond reused scratch vectors.
- One esbuild bundle; plain ES modules; node tests only for pure modules.
- Public repo rules from AGENTS.md apply (no TV unasked, PR to protected main).

## Approaches

1. **Bottom toast** (the issue's hint, `#toast` already exists): cheapest, but a name floating at the bottom of
   the screen is disconnected from the planet it names. Rejected in the mockup comparison.
2. **Proximity only** ("fly near" as the issue words it): impossible for the planets — the backdrop group is
   pinned to the camera (translation only) at 1.6–2.4k artistic units, so the plane never gets near Jupiter.
   Only the Moon and satellite are world-local. Rejected as the sole trigger.
3. **View-cone trigger + screen-position labels**: a body counts as "found" when it enters the view cone
   (or, for the Moon, when the plane comes within its radius); the label renders at the body's projected
   screen position with a CSS fade. Matches the scene's own staging ("Uranus and Neptune that only banked
   turns reveal"). **Chosen**; Rogger approved the look from the mockup.

## The how (decided)

- Landmark defs live in `src/deep-space.js` next to the art they name: backdrop planets reuse the `LANDMARKS`
  offsets (directions are constant because the backdrop never rotates); Moon and satellite use their world
  coordinates. Exported as `SPACE_LANDMARKS`.
- `src/landmark-reveal.js`: pure trigger module. `createReveals(defs)` + `updateReveals(reveals, dt, cam)`
  with one hysteresis rule: in-view time must exceed 0.7 s to show; leaving the trigger resets it instantly
  (no edge flicker, no max hold).
- `src/main.js`: builds one label div per landmark into a `#labels` layer; updates only while `state === 'play'`
  and `world.space`; hides all otherwise (pause, menu, scene switch). Projects each shown landmark's world
  position through the camera each frame.
- `static/index.html`: `#labels` container and label CSS at the HUD's type scale (uppercase, letter-spaced,
  small dot leader), phone media query like the other HUD text.
- CHANGELOG gets an Unreleased entry.

Quiet means **one name at a time**: of every body in view, the one closest to the view
centre wears the label (my call — the first headless check showed six names at the
spawn, which is noise, not discovery). The rest stay silent until they take the centre.

## Left to the builder

- Cone angle: 34° half-angle (the mockup's value) as the default.
- Moon proximity radius: start at 320 units (Moon radius 90 plus approach room); tune in the headless check so
  it does not fire at spawn and fires during the route's moon loop.
- Label offset from the body, exact fade durations (0.9 s in / 0.5 s out, per the mockup), satellite inclusion
  in the revealed set.