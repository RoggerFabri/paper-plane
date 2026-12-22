# Quality Setting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A persisted Low/Medium/High quality setting that trades pixel ratio, LOD distance and crowd density live, so weaker TVs hold 60 fps.

**Architecture:** Pure `src/quality.js` (levels, effects, storage) node-tested; `main.js` owns the menu button, the override chain and live application (renderer + debug hook + telemetry); crowd modules get count/draw-range/visible caps read from the one quality object.

**Tech Stack:** plain ES modules, three.js, `node --test`, no new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-22-quality-setting-design.md`

## Global Constraints

- No new runtime dependency; one esbuild bundle; node tests only for pure modules.
- Commit style: imperative subject, area prefix when it helps; no `feat:` convention.
- `main` protected: PR with green CI; never tag/release unasked; `COLLECTOR='' npm run build` for public builds.
- Labels Title Case ("Quality: Low/Medium/High"); menu buttons follow the existing `menuOptions()` row shape and the aria-pressed pattern of the Zen button.
- Perf: caps must not allocate per frame; LOD multiplier is a scalar multiply at the existing choice site.

## Review Focus

- Stored garbage value (old build wrote `quality=ultra`): falls back to Medium, never crashes or picks undefined level — pinned by quality.js tests.
- Changing quality mid-flight: no rebuild, no teleport, crowds shrink/grow without popping through terrain (caps only), renderer resize keeps aspect — headless check screenshots at each level.
- Low density hiding the *wrong* subset (e.g. the satellite): caps take the lowest indices of each instanced/point buffer in creation order; stars dim before vanishing — pinned by a test asserting cap math per module where cheap, else by screenshot.
- Pixel ratio 0.75 on HiDPI desktop: blurry but correct, and resizing back to High restores crispness — headless screenshot pair.
- Menu focus order: the new button sits with the other preference rows and keyboard/D-pad focus still reaches it — headless check opens both menus.

---

### Task 1: Pure quality module

**Files:**
- Create: `src/quality.js`
- Test: `tests/quality.test.js`

**Interfaces:**
- Consumes: nothing.
- Produces: `QUALITY_LEVELS = ['low','medium','high']`; `levelEffects(level) -> { pixelRatio, lodMul, density }` with low `{0.75, 0.6, 0.5}`, medium `{1, 1, 1}`, high `{1, 1.4, 1}`; `loadQuality(storage, fallback = 'medium') -> level` (storage = `{getItem}`; unknown/missing → fallback); `saveQuality(storage, level)`.

- [ ] **Step 1: failing tests** — effects table; load with fake map storage; load returns fallback for `'ultra'`, `null`, `undefined`; save writes the level; round trip.
- [ ] **Step 2: run, expect fail** (`node --test tests/quality.test.js`).
- [ ] **Step 3: implement** `src/quality.js` per signatures; no DOM, no three.
- [ ] **Step 4: run, expect pass.**
- [ ] **Step 5: commit** `git add src/quality.js tests/quality.test.js && git commit -m "Quality: pure level, effect and storage module"`.

### Task 2: Wiring — menu, override chain, live application, telemetry, caps

**Files:**
- Modify: `src/main.js` (quality state + override chain near line 64; menu row in `menuOptions()` near 195 and the builder's aria handling near 260; `setPixelRatio` + `setSize` on change and in the resize path; LOD multiplier into the `TileSet` choice site `world.js:191` via a getter the world reads; density caps applied on scene build and on change; `window.__game` gains `quality`; launch + status reports carry the level; `report('quality', …)` on change)
- Modify: crowd modules as needed for caps: `src/deep-space.js` (belt `InstancedMesh` line ~520, star points ~211), `src/world.js` (star points ~132), `src/birds.js`, gulls/balloons modules (skip-and-note if a module resists a cheap cap)
- Modify: `CHANGELOG.md` Unreleased

**Interfaces:**
- Consumes: Task 1 exports; `TileSet.farRing`/choice site; `renderer`; `menuOptions()` row shape `[label, fn]`; `report`.

- [ ] **Step 1: main.js wiring** — override chain `[launch.quality, query.get('quality'), localStorage.getItem('quality')]` validated through `loadQuality`; `cycleQuality()` persists, relabels, re-applies (renderer + caps + LOD), reports; button row `Quality: ${Level}` after the Zen row in both menus.
- [ ] **Step 2: caps** — one `applyDensity()` in main.js iterating a registry of `{ mesh | points, total }` registered by the scene builders (or a small exported list from each module); low halves each (`Math.floor(total * density)`), medium/high full; deterministic lowest-index subset.
- [ ] **Step 3: LOD multiplier** — `TileSet` reads a module-level getter (or constructor arg) so `ring >= farRing * quality.lodMul` at world.js:191; clouds' far ring too.
- [ ] **Step 4: checks** — `npm test && npm run lint && COLLECTOR='' npm run build`; then headless (pattern in `~/source/command-center/.scratchpad/earth-check.mjs`, serve `dist/` on 5173): open `?scene=islands&quality=low`, screenshot; `quality=high`, screenshot; open pause menu, click the Quality button twice, assert `__game.quality.level` cycles and `localStorage.quality` follows; zero console errors. Kill the server after.
- [ ] **Step 5: commit** all touched files, `git commit -m "Quality: menu setting for pixel ratio, LOD distance and crowd density"`.