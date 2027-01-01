# Paper Plane

A calm free-flight game for LG webOS TVs: glide a paper plane over a low-poly world by tilting the Magic Remote. No score, no timer; rings are there to fly through if you feel like it.

![Paper Plane gliding over the Islands](docs/screenshots/islands-day.png)

**[Fly it in your browser](https://roggerfabri.github.io/paper-plane/)** with mouse, arrow keys or a tilted phone — enable tilt on the title screen; the Magic Remote motion controls belong to the packaged TV app and stay untouched.

![Flight over the Islands](docs/screenshots/capture.gif)

| Islands at sunset | Candy Kingdom |
| --- | --- |
| ![Islands at sunset](docs/screenshots/islands-sunset.png) | ![Candy Kingdom](docs/screenshots/candy-day.png) |

Built with three.js, bundled into a single classic script by esbuild and packaged as a webOS web app. Developed on an LG OLED65G36LA (G3) running webOS 11.2 (Chrome 132, Mali-G52 GPU).

## Features

- Magic Remote motion controls: roll to bank and turn, tip up or down to climb or dive, wheel for speed, OK to re-centre, Back to pause. Up/Down can be inverted from Options. If the remote is asleep when you start or resume, the plane waits until you shake it awake.
- Three scenes, picked from the menu and remembered:
  - Islands: fly through golden rings over villages, forests, fields and open water. Light ripples across the waves as cloud shadows drift over the islands and sea. White surf breaks along the beaches in turquoise shallows. Look for colourful sailboats, fishing boats with fading wakes and seagulls circling the boats and coastal villages.
  - Candy Kingdom: glide over soda lakes and gingerbread villages with spinning pinwheel windmills. Look for cherry-topped soft-serve peaks, giant gummy bears on high ground, candy castles on the flats and hot-air balloons below the daytime rainbow. The forests mix swaying lollipops, cotton-candy trees, ice-cream cones, gumdrops and candy canes. Fly a pink plane with a rainbow trail through donut rings that burst into sprinkle confetti.
  - Deep Space: a stylized solar system — a Sun and all eight planets as recognizable distant landmarks (scale deliberately compressed, not scientifically to scale), a Moon to fly around close to Earth, a loose asteroid belt with open lanes between Mars and Jupiter and a rare satellite, all under the Milky Way. Pale ice-blue gates trace a fixed route through the neighbourhood, behind a darker plane with a white-blue trail. Nothing crashes: planets and rocks just nudge the plane gently aside.
- Small flocks of birds (Islands) or butterflies (Candy Kingdom).
- Choose **Time** under **Options**, from the title or pause menu. Islands has a 10- or 30-minute day–night cycle or fixed sunset, noon or night. Candy Kingdom has fixed noon and sunset only. Each scene remembers its own choice. Deep Space has a single fixed view, so it has no Time button.
- Generative music (calm pads and bells on Islands and Deep Space, a music-box arpeggio in the Candy Kingdom), speed-following wind, and a chime or a bubbly pop for each ring (Web Audio, no files). Music and sounds can be switched off.
- Terrain avoidance: the plane climbs over land ahead and slides around giant candy canes in Candy Kingdom. In Deep Space there is nothing to avoid but the bodies themselves, which nudge the plane aside without a crash, a reset or a camera shake.
- Mouse or arrow keys work in a desktop browser.
- Phone steering in the browser: **Enable tilt** on the title or pause menu calibrates the phone's gyroscope to however you hold it, handles screen orientation, and falls back to touch drag when permission is denied. The TV keeps the Magic Remote.

## Install

Download `com.rogger.paperplane_<version>_all.ipk` from [GitHub Releases](https://github.com/RoggerFabri/paper-plane/releases/latest) and install it on a TV in Developer Mode: either with [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop), or with `ares-install --device <tv> <ipk>` after enabling [Developer Mode](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app). Each release also carries `com.rogger.paperplane.manifest.json`, the manifest the webOS Homebrew Channel uses to list the app.

## Develop

```sh
npm install
npm run lint        # ESLint over src, scripts and tests
npm test            # node --test tests/
npm run serve       # build and serve dist/ on http://localhost:5173 (add ?debug for fps and draw calls)
```

Testing helpers in the browser: `?scene=islands|candy|space` picks the scene and `?aa=0` turns antialiasing off. In Islands and Candy Kingdom, `?start=<index>` opens on one of the scene's starting views (0 to 4, in the order of `starts` in `src/scenes.js`) instead of a random one. In Islands, `?day=<seconds>` sets the day length and `?phase=<0..1>` sets the starting time (0 sunrise, 0.25 noon, 0.5 sunset, 0.75 midnight). In Candy Kingdom, `?phase=0.25` selects noon and `?phase=0.49` selects sunset. Deep Space rejects the day override and only accepts `?phase=0.75`, its single fixed view.

A scene is one entry in src/scenes.js: its sky colours through the day, either an island kit and layout (islands on open water, built in src/landscape.js) or a ground (height, colour, props and their placement: continuous land with lakes, drawn by src/landmass.js), or Deep Space (`space: true` — no sky, terrain or weather: src/deep-space.js builds the backdrop and bodies, the rings trace a route, and the plane enters at the scene's spawn), plus clouds, mountains, ring style, trail, plane colours, creatures and sound style. Far-away tiles draw fewer props and lower-detail clouds to save triangles on the TV.

## Deploy to the TV

The TV is rooted with Homebrew Channel, whose root SSH (port 22) is used for installing; `ares-install` cannot run its commands over that sshd.

```sh
npm run deploy      # package with ares-package, install over root SSH, relaunch
```

`scripts/install-tv.sh` reads `TV` (default `192.168.0.50`) and `TV_PASSWORD` (default: Homebrew Channel's default root password, which works until SSH keys are provisioned). It runs `luna-send` with `ssh -tt`, because `luna-send` only answers when it has a terminal.

Dev builds report fps, draw calls and input state every 5 s to a collector on this machine's LAN address. Run `npm run collector` to receive them in `results/`; set `COLLECTOR=` (empty) when building to turn telemetry off.

## Release

```sh
git tag vX.Y.Z && git push origin vX.Y.Z
```

CI lints, tests and builds with telemetry off, then publishes the `.ipk` and the manifest to the release. What shipped when lives in [CHANGELOG.md](CHANGELOG.md). Use `https://github.com/RoggerFabri/paper-plane/releases/latest/download/com.rogger.paperplane.manifest.json` as the `manifestUrl` when listing the app in [webosbrew's apps-repo](https://github.com/webosbrew/apps-repo); it always resolves to the newest release.

## Things learned on the G3

- The Magic Remote's motion sensor (`luna://com.webos.service.mrcu`, `sensor2/getSensorEventData`) only works in a packaged app with `requiredACG: ["mrcu.query", "mrcu.operation"]`.
- Subscribing while the remote sleeps fails with error 1003 "Magic Remote is not Ready": subscribe once `getSensorState` reports `isAlive`.
- Readings only flow while the remote is in pointer mode. A pointer hidden with `webOSSystem.setCursor(<blank image>)` still counts; one hidden by inactivity does not.
- In pointer mode the OK button arrives as a mouse click, otherwise as Enter (keyCode 13).
- Tilt comes from the gravity vector: pitch up is `asin(g.y / |g|)`, roll right is `atan2(-g.x, g.z)`.
- Budget: about 1,000 draw calls or 80k triangles hold 60 fps; the GPU is fill-rate bound, so full-screen shader work costs most.

## License

MIT, see [LICENSE](LICENSE). Except `static/vendor/webOSTV.js`, which is LG Electronics' webOSTV.js library and is distributed under LG's terms.
