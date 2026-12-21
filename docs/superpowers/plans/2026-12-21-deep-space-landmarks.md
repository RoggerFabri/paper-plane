# Deep Space Landmark Reveals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In Deep Space, each named body's name fades in beside it on screen while the body is in view (Sun, planets, satellite) or near it (Moon), and fades out when it leaves.

**Architecture:** A pure trigger module (`src/landmark-reveal.js`) owns the hysteresis and is tested in node; `src/deep-space.js` exports the landmark definitions next to the art; `src/main.js` owns the DOM label layer and projects bodies through the camera only during play.

**Tech Stack:** plain ES modules, three.js (camera projection only in the DOM layer), `node --test`, no new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-21-deep-space-landmarks-design.md`

## Global Constraints

- No new runtime dependency; esbuild keeps bundling to one classic script.
- Perf budget ~1,000 draw calls / 80k triangles, fill-rate bound: labels are DOM + CSS opacity, no shader work, no per-frame allocation beyond reused scratch vectors.
- Commit style: imperative subject, area prefix when it helps; no `feat:` convention.
- `main` is protected: PR, green CI. Never push tags or releases unasked.
- Public builds: `COLLECTOR='' npm run build` for anything served or shipped.
- Node tests cover pure modules only; DOM behaviour is verified in the headless browser (playwright-cli over the installed chromium headless shell), never the user's browser.

## Review Focus

- Scene switch or pause leaving a stale label on screen: the layer must hide whenever `world.space` is false or `state !== 'play'` (pinned by the headless check in Task 2).
- Moon label firing the instant Deep Space is entered (spawn sits 140 units before route[0], possibly inside the Moon radius): the headless check screenshots at entry and during the route's moon loop; radius tuned if needed.
- Cone-edge flicker as a body crosses the view boundary: the 0.7 s enter delay and instant reset on exit are pinned by tests in Task 1.
- Backdrop planets using a constant direction: true only because the backdrop group is pinned translation-only and never rotated; if that ever changes the view trigger breaks silently (noted in `deep-space.js`, checked visually in Task 2).
- Labels drawn over the pause overlay or title menu: updates gated on `state === 'play'`; pause screenshot in Task 2.

---

### Task 1: Reveal trigger module

**Files:**
- Create: `src/landmark-reveal.js`
- Test: `tests/landmark-reveal.test.js`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `ENTER_DELAY = 0.7` (seconds, exported for the test to reference).
  - `createReveals(defs): Reveals[]` where a def is `{ name, kind: 'view' | 'near', dir?: [x,y,z], pos?: [x,y,z], cone?: degrees, dist?: units }` and a reveal is `{ name, shown: boolean, t: number }`.
  - `updateReveals(reveals, dt, cam): Reveals[]` where `cam = { pos: {x,y,z}, lookDir: {x,y,z} }` (plain objects; three.js `Vector3` satisfies both). Returns the same array, mutated in place.

- [ ] **Step 1: Write the failing test**

`tests/landmark-reveal.test.js`, six tests over plain arrays/objects:

```js
test('view: shows only after ENTER_DELAY inside the cone', ...)   // dir [0,0,1], lookDir [0,0,1]: t<0.7 shown false, t>=0.7 shown true
test('view: hides at once on exit and needs ENTER_DELAY again', ...) // flip lookDir to [0,0,-1]: shown false, t 0; re-enter 0.4 s: still false; 0.4 s more: true
test('view: cone angle decides in vs out', ...)                    // cone 34: 30 deg off axis in, 40 deg off out
test('near: shows within dist and hides beyond', ...)              // pos [0,0,100], dist 320: cam at origin shows after delay; cam at [0,0,400] never
test('view: falls back to the direction from camera to pos', ...)  // def without dir, pos [0,0,100], cam at origin looking [0,0,1]: shows; cam at [0,0,50] looking [0,0,-1]: hidden
test('enter delay scales with dt', ...)                            // two 0.4 s updates show, same as one 0.8 s
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/landmark-reveal.test.js`
Expected: FAIL, cannot find module `../src/landmark-reveal.js`.

- [ ] **Step 3: Implement `src/landmark-reveal.js`**

Signatures as above. View trigger: direction = `dir` if present else `normalize(pos - cam.pos)`; in view when the angle to `cam.lookDir` is under `cone` (default 34°), compared with a dot product against normalised vectors. Near trigger: in view when `dist(pos, cam.pos) < dist` (default 400). Hysteresis: `t += inView ? dt : 0; shown = inView && t >= ENTER_DELAY`. No max hold, no re-arm timer beyond the reset.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/landmark-reveal.test.js`
Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
git add src/landmark-reveal.js tests/landmark-reveal.test.js
git commit -m "Landmarks: pure reveal trigger with view and proximity kinds"
```

### Task 2: Deep Space defs, label layer, wiring

**Files:**
- Modify: `src/deep-space.js` (export `SPACE_LANDMARKS` after the `LANDMARKS` table and `SAT`)
- Modify: `src/main.js` (imports, label layer build, per-frame update, clear on non-play/non-space)
- Modify: `static/index.html` (`#labels` div + `.landmark` CSS with the 480px media query)
- Modify: `CHANGELOG.md` (Unreleased → Added)

**Interfaces:**
- Consumes: Task 1's `createReveals` / `updateReveals` / `ENTER_DELAY`; `LANDMARKS` (name → `THREE.Vector3` offset), `MOON`, `SAT` from `deep-space.js`; `world.space`, `state`, `camera`, `flight` from `main.js`.
- Produces: `SPACE_LANDMARKS: [{ name, kind, dir?, pos?, cone?, dist? }]` — title-case display names (`Sun`, `Mercury`, `Venus`, `Earth`, `Mars`, `Jupiter`, `Saturn`, `Uranus`, `Neptune`, `Moon`, `Satellite`); planets `kind: 'view'` with `dir` = normalised `LANDMARKS` offset; `Moon` `kind: 'near'`, `pos` = moon world coords, `dist: 320`; `Satellite` `kind: 'view'` with `pos` = satellite world coords.

- [ ] **Step 1: Export `SPACE_LANDMARKS` from `src/deep-space.js`**

Built from the existing `LANDMARKS` offsets (`.clone().normalize()` into arrays), `MOON` and `SAT`; values per the Interfaces block. Comment why backdrop directions are constant (group pinned translation-only).

- [ ] **Step 2: Label layer and CSS in `static/index.html`**

`<div id="labels"></div>` after `#toast`; CSS matching the mockup at HUD scale: fixed layer, children absolutely positioned, uppercase, letter-spacing ~0.3em, ~26px (14px under 480px), soft white, `text-shadow`, 3px dot leader, `opacity` transition 0.9s in / 0.5s out via two classes or transition on opacity with different durations keyed off a `show` class; `pointer-events: none`.

- [ ] **Step 3: Wire the update in `src/main.js`**

Build one div per `SPACE_LANDMARKS` entry once at startup into `#labels`. In `frame()`, after `placeCamera(dt)` and only when `world.space && state === 'play'`: `updateReveals(reveals, dt, { pos: camera.position, lookDir: camera.getWorldDirection(scratchDir) })`, then for each shown landmark project its world position (backdrop: `camera.position + dir * 1900`-style offset — use the def's stored offset vector; local: `pos`) through `camera` into screen px and set the div's transform/opacity; hide every div when the gate fails. Reuse module-scope scratch `THREE.Vector3`s. No allocation per frame.

- [ ] **Step 4: Run tests, lint and build**

Run: `npm test && npm run lint && COLLECTOR='' npm run build`
Expected: all pass; build emits `dist/`.

- [ ] **Step 5: Headless browser check**

Check `lsof -iTCP:5173 -sTCP:LISTEN` first; serve with `npm run serve` if free. In playwright-cli (chromium headless shell, throwaway context): open `http://localhost:5173/?scene=space`, start the flight, screenshot at entry (no Moon label expected), ~6 s in (a planet label visible beside its body), and with the pause overlay open (no labels). Confirm zero console errors. Tune `dist` or `cone` only if the screenshots disagree with the spec. Kill the server when done.

- [ ] **Step 6: CHANGELOG Unreleased entry and commit**

One Added bullet: Deep Space bodies reveal their names quietly in view. Then:

```bash
git add src/deep-space.js src/main.js static/index.html CHANGELOG.md
git commit -m "Scenes: Deep Space reveals body names beside them in view"
```