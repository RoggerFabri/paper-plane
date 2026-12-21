# Contributing to Paper Plane

Thanks for wanting to make it better! This is a small, calm game, so the
bar for contributions is "does it keep the flight calm and the frame rate
at 60", not feature count.

## The design invariants

- No score, no timer, no pressure. Rings are optional; discovery is the reward.
- Motion stays gentle: no sudden camera moves, no loud feedback.
- Performance budget on the reference TV (LG G3, webOS 11): about 1,000 draw
  calls or 80k triangles hold 60 fps, and the GPU is fill-rate bound, so
  full-screen shader work costs most. Big visual ideas should say what they
  cost.

Anything that works against those is likely to be declined, no matter how
nicely built.

## Ways to contribute

- Issues labeled [good first issue](https://github.com/RoggerFabri/paper-plane/labels/good%20first%20issue) are scoped for a first PR.
- Content is the biggest lever: a new scene, creatures, props, landmarks. A
  scene is one entry in `src/scenes.js` — sky colours, an island kit or a
  ground, clouds, rings, trail, plane colours, sound style.
- Bug fixes with a reproduction, and docs, win always.

## Setup

```sh
npm install
npm run lint     # ESLint over src, scripts and tests
npm test         # node --test tests/
npm run serve    # build and serve dist/ on http://localhost:5173
```

Browser testing helpers: `?scene=islands|candy`, `?phase=<0..1>` (0 sunrise,
0.25 noon, 0.5 sunset, 0.75 midnight), `?day=<seconds>`, `?aa=0`, and
`?debug` for the fps and draw-call readout. Tests are plain `node --test`
files in `tests/`; they must stay deterministic and fast — no TV, no browser.

The Magic Remote motion sensor only works in the packaged app on a TV
(`src/remote.js`, gated on `window.webOS`). Everything else — flight, scenes,
menus — runs identically in a desktop browser with mouse or arrow keys, so
you can develop and screenshot without a TV.

## Where things live

- `src/scenes.js` — the scene catalogue; start here for content work.
- `src/landscape.js`, `src/landmass.js`, `src/coast.js` — islands and ground.
- `src/world.js`, `src/flight.js`, `src/plane.js` — world assembly and flight.
- `src/input.js` — Magic Remote, mouse, keyboard.
- `src/daynight.js`, `src/clock.js`, `src/audio.js`, `src/water.js` — sky, time, sound, sea.
- `scripts/` — version stamping, release manifest, TV install, telemetry collector.
- `.github/workflows/ci.yml` — lint, test, package, and tag-driven releases.

## Code style

Plain ES modules, no framework, bundled by esbuild into a single classic
script (`build.mjs`). Do not add a runtime dependency without opening an
issue first — the app ships as one `.ipk` on a TV with a modest GPU.
`npm run lint` must pass, and new behaviour gets a test in `tests/`.

## Pull requests

Fork, branch, push, open a PR. The **Protect main** ruleset requires one
approval and a green `build` check, so expect a review round.

- Commit style: imperative subject, an area prefix when it helps
  (`Scenes:`, `CI:`, `README:`), no `feat:`/`fix:` convention.
- Visual changes: include a screenshot or a short capture in the PR.
- Keep PRs to one idea; the review is faster and the history cleaner.

## Releasing (maintainers)

1. Land a `CHANGELOG.md` entry for the version in a PR.
2. `git tag vX.Y.Z && git push origin vX.Y.Z` — CI lints, tests, packages with
   telemetry off, stamps the version from the tag, and publishes the `.ipk`
   plus the Homebrew Channel manifest to the release.
3. The manifest URL used by listings is stable:
   `https://github.com/RoggerFabri/paper-plane/releases/latest/download/com.rogger.paperplane.manifest.json`.

## Reporting bugs

Use the bug report template and include your environment: TV model, webOS
version and app version — or browser and OS if you saw it under
`npm run serve`. The `?debug` overlay's fps and draw-call numbers are
genuinely useful.