# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project numbers its releases with `vX.Y.Z` tags.

## [0.9.12] - 2027-01-01

### Changed

- On the TV, the plane now waits for a sleeping Magic Remote when you start or resume: shake the remote to take off, and the way you hold it becomes level flight. An arrow key also takes off, and Back returns to the menu.

## [0.9.11] - 2026-12-31

### Changed

- Updated the three.js graphics library to 0.188. The scenes look the same as before.

## [0.9.10] - 2026-12-27

### Fixed

- Candy Kingdom's hills no longer shift shape and colour as you fly. The ground stays pinned to the same spots, and finer detail eases in as you approach.

## [0.9.9] - 2026-12-27

### Changed

- Island beaches slope into the sea instead of ending in a step, and the surf follows the new waterline.
- Hills come in four greens and dry out towards the top.
- Small islands have irregular coastlines, and some have a tall and a low hill on a meadow, so their hills, trees and houses have moved.

### Fixed

- A crack in the shore of every island that let the sea show through.
- Trees that floated just above the ground.

## [0.9.8] - 2026-12-27

### Added

- Islands and Candy Kingdom open on one of five hand-picked views each, a different one from the launch before. `?start=<0..4>` picks one for testing.

### Changed

- Every shader a scene can show is now compiled behind the menu. Candy Kingdom used to rebuild its confetti shader at every ring, and the first ring, near cloud or starry sky could compile one mid-flight.

## [0.9.7] - 2026-12-26

### Changed

- Arrow keys ease into and out of a turn instead of snapping to full tilt, so a tap nudges the plane and the view no longer shakes; holding a key still reaches full bank.
- Menu buttons and scene pills have a dark translucent fill, and the chosen scene is near-white with dark text, so labels stay readable over a busy view.

## [0.9.6] - 2026-12-22

### Added

- Contact shadows and baked occlusion ground the Candy props; Quality High now renders at the display's resolution on HiDPI screens (capped at 2x, and at 1x on TVs and low-memory devices).
- The status report carries p95 frame time and long-frame counts, and the performance budget test covers a full live frame at every quality.

### Changed

- Quality, Language, Time, Up/Down, Music and Sounds moved from the title and pause menus into an **Options** menu with a Back button.
- Distant clouds and off-screen props are culled and only touched instance buffers are uploaded, cutting the triangle and upload spikes at tile crossings.
- The sky draws last among opaque meshes, so covered sky pixels are no longer shaded.
- Holding Back or Enter no longer punches through two menus at once.

## [0.9.5] - 2026-12-22

### Changed

- The speed bar moved to the bottom centre, shrank, went pale, dims while idle and hides in Zen Mode.

## [0.9.4] - 2026-12-22

### Changed

- The title screen flies a predefined gentle weave instead of circling right forever.

### Added

- A Language button in the title and pause menus cycles English and Brazilian Portuguese, remembers the choice, and relabels the whole menu at once.

## [0.9.3] - 2026-12-22

### Added

- Brazilian Portuguese: menus, scene names, Time modes and on-screen hints now come in English and pt-BR, picked from the browser or TV language at start-up; `?lang=pt-BR` or `?lang=en` overrides it for one visit.

## [0.9.2] - 2026-12-22

### Removed

- The title menu tagline; the menu opens straight on the title and the Fly button.

## [0.9.1] - 2026-12-22

### Added

- The title menu shows the release version the build was stamped with, in the corner; the pause menu stays clean.

## [0.9.0] - 2026-12-22

### Added

- Wildlife notices you: skim past gulls and they scatter, fly close to birds or butterflies and they swirl up, then everyone settles back a couple of seconds after you have gone.

## [0.8.0] - 2026-12-22

### Added

- Quality: Low/Medium/High in the title and pause menus, so weaker TVs can hold 60 fps. Low renders at three quarters of the resolution, switches to plainer distant scenery sooner and draws fewer stars, rocks, creatures and balloons; High keeps detail further out. Medium is the default, the choice is remembered, and `?quality=` overrides it for one visit.

### Fixed

- Candy Kingdom villages, castles and other landmarks now grow out of the ground as you approach instead of popping into view.

## [0.7.0] - 2026-12-21

### Added

- Earth joins the Moon as a local companion: the pair is the centre of the Deep Space neighbourhood. Earth is the bigger of the two, nudges the plane gently like every other body, and reveals its name as you close in.

## [0.6.0] - 2026-12-21

### Added

- Deep Space names what you fly past: a body's name fades in beside it while the body is in view — the Sun, the eight planets, the satellite — and the Moon's as you close on it, then fades out again. One name at a time, the body closest to the view centre.

## [0.5.0] - 2026-12-21

### Added

- **Zen Mode** lets you fly without rings, direction arrows, or ring chimes. It remembers your choice without changing your music or sound settings.
- Controls shown in the menu now match your device: Magic Remote, touch or tilt, or mouse and keyboard.

### Changed

- Pick Islands, Candy Kingdom, or Deep Space directly from the title or pause menu.

## [0.4.0] - 2026-12-21

### Added

- **Deep Space**, a third scene: a stylized solar system — a Sun, all eight planets as recognizable distant landmarks (scale deliberately compressed, not scientifically to scale), a Moon to fly around close to Earth, a loose asteroid belt with open lanes between Mars and Jupiter, a rare satellite and the Milky Way overhead. Pale ice-blue gates trace a fixed route behind a darker plane with a white-blue trail. Bodies nudge the plane gently aside — no crash, damage, reset or camera shake. Entering the scene drops the plane at its spawn instead of carrying the old position across, and the Time button steps aside: the view is fixed.

## [0.3.0] - 2026-12-21

### Changed

- Clouds fade smoothly near the camera without changing shape, keeping the flight path visible.
- Islands surf breaks into softer stretches of foam.
- Candy Kingdom offers fixed noon and sunset. Islands keeps its day–night cycle and its own time setting.

### Removed

- Farmland patches from island settlements. At distance the flat crop strips read as a stray texture or flag lying on the hill, not as fields; houses, barns and trees carry the village look on their own.

### Added

- A soft blob shadow under the plane on approach and skims — over water it rides the waves, over land it clears the terrain under its footprint. At cruise altitude the chase camera looks past it, so high flight stays clean.
- Phone steering in the browser build: an **Enable tilt** button on the title and pause menus calibrates the phone's gyroscope to the current hold, follows screen orientation, and falls back to touch drag when permission is denied. The packaged TV app keeps the Magic Remote.

## [0.2.0] - 2026-12-21

First public release.

### Added

- Two scenes, remembered between launches: **Islands** (golden rings over villages, forests and open water, with surf, sailboats, fishing boats and circling gulls) and **Candy Kingdom** (soda lakes, gingerbread villages, pinwheel windmills, gummy bears, hot-air balloons and a rainbow).
- Magic Remote motion controls in the packaged app — roll to bank, tip to climb or dive, wheel for speed, OK to re-centre, Back to pause — plus mouse and arrow keys in a desktop browser.
- A 10- or 30-minute day-night cycle, or fixed sunset, noon and night, with moving sun, twilight, stars, moon and shooting stars.
- Generative music and sound effects built with Web Audio — no audio files.
- Optional rings to fly through; no score, no timer.
- Terrain avoidance: the plane climbs over land ahead and slides around giant candy canes.
- CI that lints, tests and packages on every push and pull request; tag pushes publish a GitHub Release with the `.ipk` and a Homebrew Channel manifest (`com.rogger.paperplane.manifest.json`, sha256 of the package).
- MIT license.

[0.9.12]: https://github.com/RoggerFabri/paper-plane/releases/tag/v0.9.12
[0.9.11]: https://github.com/RoggerFabri/paper-plane/releases/tag/v0.9.11
[0.9.10]: https://github.com/RoggerFabri/paper-plane/releases/tag/v0.9.10
[0.9.9]: https://github.com/RoggerFabri/paper-plane/releases/tag/v0.9.9
[0.9.8]: https://github.com/RoggerFabri/paper-plane/releases/tag/v0.9.8
[0.9.7]: https://github.com/RoggerFabri/paper-plane/releases/tag/v0.9.7
[0.9.4]: https://github.com/RoggerFabri/paper-plane/releases/tag/v0.9.4
[0.9.3]: https://github.com/RoggerFabri/paper-plane/releases/tag/v0.9.3
[0.9.2]: https://github.com/RoggerFabri/paper-plane/releases/tag/v0.9.2
[0.9.1]: https://github.com/RoggerFabri/paper-plane/releases/tag/v0.9.1
[0.9.0]: https://github.com/RoggerFabri/paper-plane/releases/tag/v0.9.0
[0.8.0]: https://github.com/RoggerFabri/paper-plane/releases/tag/v0.8.0
[0.7.0]: https://github.com/RoggerFabri/paper-plane/releases/tag/v0.7.0
[0.6.0]: https://github.com/RoggerFabri/paper-plane/releases/tag/v0.6.0
[0.5.0]: https://github.com/RoggerFabri/paper-plane/releases/tag/v0.5.0
[0.4.0]: https://github.com/RoggerFabri/paper-plane/releases/tag/v0.4.0
[0.3.0]: https://github.com/RoggerFabri/paper-plane/releases/tag/v0.3.0
[0.2.0]: https://github.com/RoggerFabri/paper-plane/releases/tag/v0.2.0