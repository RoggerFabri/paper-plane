# AGENTS.md

Project rules for coding agents working in this repository. The human guide is
[CONTRIBUTING.md](CONTRIBUTING.md); the product, hardware and release story is
[README.md](README.md). Harness-level rules (search tools, account picking,
output shape) live outside the repo and are not repeated here.

## What this is

A low-poly paper-plane glider for LG webOS TVs (three.js, bundled by esbuild
into one classic script, packaged as a `.ipk`) and, from the same build, a
desktop and mobile browser game on GitHub Pages. Reference hardware: an LG G3
on webOS 11.2 (Chrome 132, Mali-G52). Most work needs no TV.

## Hard rules

- **Never touch the TV unasked.** `npm run deploy`, `scripts/install-tv.sh` and
  `ares-install` SSH into the user's rooted TV and reflash it. Only on an
  explicit request, in that turn.
- **Public builds bake telemetry off.** A bare `npm run build` stamps the LAN
  collector URL in; use `COLLECTOR='' npm run build` (or `npm run package`) for
  anything that ships or is served publicly. Dev builds report fps every 5 s.
- **Never push tags or create releases unasked.** A `vX.Y.Z` tag publishes a
  public GitHub Release immediately.
- **`main` is protected**: pull request, one approval, green `build`. The admin
  bypass exists; still prefer the PR so checks and review happen.
- **The repo is public**: no secrets, tokens, device IPs or passwords in
  commits, issues, PRs or comments.
- **Clean up what you start.** Check `lsof -iTCP:5173 -sTCP:LISTEN` before
  starting a server — an older session's may already serve `dist/`. Kill
  collectors, servers, worktrees and temp files before finishing.
- **Bound every wait.** `timeout` on long commands, `gh run watch --exit-status`
  with a deadline, max-iteration retry loops. A network blip must not hang a
  session.

## Commands

```sh
npm install
npm run lint     # ESLint over src, scripts and tests
npm test         # node --test tests/ — deterministic, no DOM, no TV
npm run serve    # build + serve dist/ on http://localhost:5173
```

Browser helpers: `?scene=islands|candy`, `?phase=<0..1>` (0 sunrise, 0.25 noon,
0.5 sunset, 0.75 midnight), `?day=<seconds>`, `?aa=0`, `?debug` for the fps and
draw-call overlay.

Visual checks go through the headless browser (Playwright's chromium headless
shell is installed; `playwright-cli` wraps it). Do not drive the user's
browser for automated captures or tests.

## Code conventions

- Plain ES modules, no framework. No new runtime dependency without an issue
  first: the app ships as one `.ipk` onto a weak GPU.
- esbuild bundles everything into a single classic script; keep it that way.
- A scene is one data entry in `src/scenes.js`. Content work (props, creatures,
  layouts) belongs there, not in engines.
- Tests are `node --test` files in `tests/` over pure modules. three.js
  geometry works in node; anything DOM-based does not get a test here — verify
  that kind in the headless browser instead.
- Commit style: imperative subject, an area prefix when it helps
  (`Scenes:`, `CI:`, `README:`), no `feat:`/`fix:` convention.
- **Performance budget**: about 1,000 draw calls or 80k triangles hold 60 fps on
  the reference TV, and the GPU is fill-rate bound, so full-screen shader work
  costs most. Visual features state their cost in the PR.

## TV and webOS notes

README's "Things learned on the G3" is the source of truth (motion sensor only
in the packaged app, pointer-mode quirks, `luna-send` needing a tty). One rule
agents must not break: phone tilt (`src/gyro.js`) starts only where
`DeviceOrientationEvent` exists and webOS does not — the Magic Remote keeps the
TV.

## Where things live

- `README.md` — features, install, release, G3 lessons.
- `CONTRIBUTING.md` — the human path: setup, style, PR flow.
- `CHANGELOG.md` — one entry per release, Keep a Changelog format.
- `docs/superpowers/specs/` and `docs/superpowers/plans/` — design docs and
  implementation plans from supervised sessions; new designs go there.
- `.github/` — issue templates, CODEOWNERS, workflows (CI + releases in
  `ci.yml`, the Pages demo in `pages.yml`).