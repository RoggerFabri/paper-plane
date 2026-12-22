# Candy Grow-In Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ring-limited props (Candy villages, castles) grow from scale 0 over 1.2 s when unlocked by distance instead of popping into existence.

**Architecture:** `TiledProps` in `src/world.js` gains a placement diff and a per-frame grow tick; everything else (gates, budgets, ground queries) is unchanged.

**Tech Stack:** plain ES modules, three.js, `node --test` (three imports work in node tests).

**Spec:** `docs/superpowers/specs/2026-12-22-candy-grow-in-design.md`

## Global Constraints

- No new dependency; no budget change; ring values stay 2/3; non-ring items untouched.
- Zero per-frame matrix work when no grow is in flight.
- Commit style: imperative subject, area prefix when it helps; PR to protected main; never tag/release unasked; `COLLECTOR='' npm run build`.
- Headless pattern: scripts in `~/source/command-center/.scratchpad/`, chromium_headless_shell via playwright-core from `/opt/homebrew/lib/node_modules/@playwright/cli/node_modules`, `?debug` query for `__game`, serve `dist/` on 5173 and kill the server after.

## Review Focus

- A village unlocking mid-glide must grow, not snap: node test asserts scale near 0 right after unlock and full after GROW — pinned in Task 1.
- Ground/collision queries must not see half-grown props as solid: whatever reads `items` (height queries, collision) must behave sanely at scale 0 — check the query sites and note the behaviour in the PR.
- Rapid scene switch or quality change mid-grow must not leave ghost transitions: rebuild paths (`centre = null`, `setLodMul`) reset the transition list.
- Steady state must be bit-identical to today: instance counts and matrices after GROW equal the pre-change placement — node test compares against a grown-complete snapshot.
- The pop detector must now see no full-scale jump: rerun `candy-pop-check.mjs` logic but assert scale deltas per event are gradual (sample scales, not positions).

---

### Task 1: Grow transitions in TiledProps

**Files:**
- Modify: `src/world.js` (TiledProps: placement diff keyed by variant + rounded position; transition list; `tick(dt)` easing scale 0→1 ease-out over GROW = 1.2 s and rewriting only transitioning instance matrices; reset transitions when `centre` is invalidated; call `tick` from the world's per-frame update where `land.update`/`clouds.update` are driven)
- Test: `tests/tiled-props.test.js` (new; fake parent Group + small BoxGeometry variants; place returns ring-limited and plain items)

**Interfaces:**
- Consumes: existing `TiledProps` constructor/update contract.
- Produces: `TiledProps.prototype.tick(dt)`; unchanged `update(x, z)`; `items` entries keep `{ variant, position, scale, angle }` with scale growing visually and in `items`.

- [ ] **Step 1: failing tests** — (a) unlock: after moving centre so a ring-limited item appears, its instance matrix scale ≈ 0; after `tick(GROW)` full; (b) leave: item removed from items at once; (c) counts: `mesh.count` sums equal pre/post grow; (d) idle: `tick` with no transitions writes nothing (spy on instanceMatrix.needsUpdate).
- [ ] **Step 2: run, expect fail.**
- [ ] **Step 3: implement** per spec; ease-out (e.g. `1 - (1 - t)^3`); key = variant + rounded x/z.
- [ ] **Step 4: run, expect pass; then `npm test && npm run lint && COLLECTOR='' npm run build`.**
- [ ] **Step 5: headless** — adapt `candy-pop-check.mjs`: on each unlock event sample the item's scale over 1.5 s; assert monotone ramp 0→1 and screenshot mid-grow; zero console errors. Kill server.
- [ ] **Step 6: CHANGELOG Unreleased bullet + commit** `git commit -m "Scenes: Candy landmarks grow in instead of popping"`.