# Graphics quality setting — design

Date: 2026-12-22. Issue #6. Approved in conversation 2026-12-21/22 after Rogger asked how it
would work; decisions he confirmed: manual three-state menu setting (no auto-detect in this
cut), default **Medium** on first run.

## Intent

Weaker TVs hold 60 fps by trading resolution and detail; good machines can keep or gain
detail. The distance-scaling lever from #8 and the renderer's pixel ratio already exist —
this exposes them as one persisted setting.

## Goals

- "Quality: Low/Medium/High" button in the title and pause menus, cycling on click,
  Title Case labels, persisted in `localStorage.quality` like `zenMode` and `scene`.
- One `quality` object read live; **no scene rebuilds** on change:
  - pixel ratio: 0.75 / 1 / 1 (`renderer.setPixelRatio`, then `setSize` again).
  - LOD distance multiplier on the #8 lever: 0.6 / 1 / 1.4, applied where `TileSet`
    chooses far variants (`ring >= farRing * mul`).
  - density caps 0.5 / 1 / 1 on instanced/point crowds: belt rocks, birds/butterflies,
    gulls, balloons, and both star point clouds — via `InstancedMesh.count`,
    `Points` draw range, or `visible` on the lowest-index subset, deterministic order.
- Override chain like the scene: launch param → `?quality=` → localStorage → default.
- Telemetry: level in the launch and 5 s status reports; `report('quality', …)` on change.
- `window.__game` (debug-gated, as today) gains the quality object so headless checks
  can assert effects without new globals in production.

## Non-goals

- Auto-detect / fps-suggested toast (follow-up issue if needed).
- Antialias changes (context-created; recreating mid-flight not worth it), shadow blob
  (one mesh), geometry buffers (counts cap what is drawn).
- New dependencies.

## Approaches

1. **Single live lever object** (chosen): everything above reads one object each frame or
   on change; cheapest, no rebuilds, node-testable pure module for levels/effects/storage.
2. Rebuild scenes on change: simple in theory, but rebuilds mid-flight risk state loss and
   the crowds are already instance-capped — rejected.
3. Auto-detect first: unpredictable on shared TVs and untestable headlessly — deferred.

## Left to the builder

Exact crowd modules touched beyond the list (if a module resists a cheap cap, skip it and
say so in the PR); where the LOD multiplier threads through (a field read at the choice
site); label copy beyond "Quality: Low/Medium/High".