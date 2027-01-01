// Paper Plane: free flight by tilting the Magic Remote. No score, no timer; rings are just there to fly through.
import * as THREE from 'three';
import { World } from './world.js';
import { launchClock, nextTimeMode, applyTimeMode, timeLabel as modeTimeLabel } from './clock.js';
import { QUALITY_LEVELS, levelEffects, loadQuality, saveQuality } from './quality.js';
import { SCENES, SCENE_ORDER } from './scenes.js';
import { createScenePicker } from './scene-picker.js';
import { controlCopy } from './control-help.js';
import { t, resolveLocale, LANGUAGES, languageName } from './strings.js';
import { Birds } from './birds.js';
import { idleControls } from './title-idle.js';
import { Balloons } from './balloons.js';
import { Boats } from './boats.js';
import { Gulls } from './gulls.js';
import { createPlaneMesh, paintPlane, createTrails } from './plane.js';
import { Rings } from './rings.js';
import { waterHeight } from './water.js';
import { Input } from './input.js';
import { FLIGHT, createFlightState, stepFlight } from './flight.js';
import { pickStart, startOverride } from './start-pick.js';
import { nudgeOffSpaceBodies } from './space-flight.js';
import { SPACE_LANDMARKS } from './deep-space.js';
import { createReveals, updateReveals } from './landmark-reveal.js';
import { createSpeedFade, stepSpeedFade } from './speed-fade.js';
import { SoundScape } from './audio.js';
import { createFrameStats } from './frame-stats.js';
import { createSettle, stepSettle } from './settle.js';

const launch = JSON.parse(window.webOSSystem?.launchParams || window.PalmSystem?.launchParams || '{}');
const query = new URLSearchParams(location.search);
const debug = !!launch.debug || query.has('debug');
const $ = (id) => document.getElementById(id);
// Menu and hint language: launch param, then ?lang=, then the saved choice, then the browser's.
let LANG = resolveLocale(launch.lang, query.get('lang'), localStorage.getItem('lang'), navigator.language);
const tr = (key) => t(LANG, key);
document.documentElement.lang = LANG;

// ---------------------------------------------------------------- telemetry (dev builds: posts to the collector on the Mac)
const COLLECTOR = __COLLECTOR__;
const SESSION = new Date().toISOString().replace(/[:.]/g, '-');
const queue = [];
function report(type, data = {}) {
  if (!COLLECTOR) return;
  queue.push({ type, at: Date.now(), ...data });
  if (queue.length > 200) queue.shift();
}
setInterval(() => {
  if (!COLLECTOR || !queue.length) return;
  const batch = queue.splice(0);
  fetch(`${COLLECTOR}/log?session=paperplane-${SESSION}`, { method: 'POST', body: JSON.stringify(batch) }).catch(() => {});
}, 2000);
addEventListener('error', (e) => report('error', { message: e.message, src: e.filename, line: e.lineno }));

// The release tag the build was stamped with (CI writes dist/appinfo.json); the title menu shows it.
let appVersionText = '';
fetch('./appinfo.json')
  .then((r) => r.json())
  .then((j) => {
    appVersionText = `v${j.version}`;
    if (openMenu === 'title') {
      $('version').textContent = appVersionText;
      $('version').hidden = false;
    }
  })
  .catch(() => {});

// ---------------------------------------------------------------- scene
const antialias = launch.aa !== false && query.get('aa') !== '0';
// Graphics quality: launch param, then ?quality=, then the menu's stored choice, then Medium. One object,
// changed in place, so everything that reads it sees the current level.
const startLevel = [launch.quality, query.get('quality')].find((level) => QUALITY_LEVELS.includes(level)) ?? loadQuality(localStorage);
// What High's resolution depends on; read on every use, as zoom and a move to another screen change the ratio.
const device = () => ({
  devicePixelRatio: window.devicePixelRatio,
  deviceMemory: navigator.deviceMemory,
  tv: !!(window.webOSSystem || window.PalmSystem),
});
const quality = { level: startLevel, ...levelEffects(startLevel, device()) };
const renderer = new THREE.WebGLRenderer({ antialias, powerPreference: 'high-performance' });
renderer.setPixelRatio(quality.pixelRatio);
renderer.setSize(innerWidth, innerHeight);
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.5, 2600);
addEventListener('resize', () => {
  const { pixelRatio } = levelEffects(quality.level, device());
  if (pixelRatio !== quality.pixelRatio) renderer.setPixelRatio((quality.pixelRatio = pixelRatio));
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ?day=<seconds> and ?phase=<0..1> (or launch params dayLength/phase) override the day-night clock for testing:
// a day override wins over the stored Time mode for this launch only, a phase one sets the starting phase.
// Candy only shows its presets: there the day override never starts the clock and the phase picks a
// preset only on an exact match. ?scene=<id> (or launch param scene) picks the scene; otherwise the
// last one chosen in the menu.
const dayParam = Number(launch.dayLength ?? query.get('day')) || undefined;
const phaseParam = launch.phase ?? query.get('phase');
let sceneId = [launch.scene, query.get('scene'), localStorage.getItem('scene')].find((id) => SCENES[id]) ?? SCENE_ORDER[0];
// Each scene keeps its Time choice in its own key: Islands in `timeMode`, Candy in `candyTimeMode`.
const timeKey = (id) => (id === 'candy' ? 'candyTimeMode' : 'timeMode');
const sceneClocks = new Map();
const clock = launchClock(SCENES[sceneId], localStorage.getItem(timeKey(sceneId)), dayParam, phaseParam == null ? undefined : Number(phaseParam));
let timeModeId = clock.modeId;
let world = new World(scene, SCENES[sceneId], { dayLength: clock.dayLength, phase: clock.phase });
// Deep Space has no creatures; only the terrain scenes do.
let birds = SCENES[sceneId].creatures ? new Birds(scene, SCENES[sceneId].creatures) : null;
let balloons = SCENES[sceneId].balloons ? new Balloons(scene) : null;
// Boats keep off land: in island scenes groundHeight is -Infinity over open water.
const onLand = (x, z) => world.groundHeight(x, z) > 0;
let boats = SCENES[sceneId].boats ? new Boats(scene, onLand) : null;
let gulls = boats ? new Gulls(scene, boats, world.land) : null;
// Far-variant distance and crowd density of the current world; run again whenever a scene is built.
function applyWorldQuality() {
  world.setQuality(quality);
  birds?.setDensity(quality.density);
  balloons?.setDensity(quality.density);
  gulls?.setDensity(quality.density);
}
applyWorldQuality();
const plane = createPlaneMesh(SCENES[sceneId].plane);
scene.add(plane);
// Soft blob shadow on water or ground, shown on approach and skims: from the chase camera
// the spot straight below a cruising plane is out of frame, so only low flight gets one.
const shadow = new THREE.Mesh(
  new THREE.CircleGeometry(1.7, 20),
  new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }),
);
shadow.rotation.x = -Math.PI / 2;
scene.add(shadow);
let trails = createTrails(scene, SCENES[sceneId].trail, SCENES[sceneId].trailColor);
const rings = new Rings(scene, SCENES[sceneId].rings, (x, z) => world.groundHeight(x, z));
const input = new Input({ invertPitch: localStorage.getItem('invertPitch') === '1' });
input.motion.start();
const sound = new SoundScape();
sound.setStyle(SCENES[sceneId].sound);
sound.start();
// Browsers only allow audio after a click or key press; the first one starts it.
addEventListener('mousedown', () => sound.start());
addEventListener('keydown', () => sound.start());

const flight = createFlightState();
// A launch opens on one of the scene's starts, not the one the launch before it had. ?start=<index> (or launch
// param start) picks one for testing and is not remembered; anything else than an index in the list is ignored.
function launchStart() {
  const { starts } = SCENES[sceneId];
  if (!starts) return;
  const key = `start.${sceneId}`;
  let index = startOverride(starts.length, launch.start, query.get('start'));
  if (index === undefined) {
    index = pickStart(starts.length, Math.random(), localStorage.getItem(key));
    // A failed write must not stop the launch; the next one may just repeat this start.
    try { localStorage.setItem(key, index); } catch { /* storage full */ }
  }
  Object.assign(flight, starts[index]);
}
launchStart();
// Deep Space's neighbourhood sits at fixed world coordinates, so entering it (at launch or from the menu)
// drops the plane at the scene's spawn instead of carrying the previous world's position across. Scenes
// without a spawn keep flying on from wherever they were, as before.
function spawnFlight() {
  const spawn = SCENES[sceneId].spawn;
  if (spawn) Object.assign(flight, spawn, { pitch: 0, bank: 0, speed: 32 });
}
spawnFlight();
let state = 'title';

// ---------------------------------------------------------------- menus
const pitchLabel = () => `${tr('menu.pitch')}: ${tr(input.invertPitch ? 'value.inverted' : 'value.normal')}`;
const onOff = (on) => tr(on ? 'value.on' : 'value.off');
function togglePitch(button) {
  input.invertPitch = !input.invertPitch;
  localStorage.setItem('invertPitch', input.invertPitch ? '1' : '0');
  button.textContent = pitchLabel();
}
let zenMode = localStorage.getItem('zenMode') === '1';
const zenLabel = () => `${tr('menu.zen')}: ${onOff(zenMode)}`;
function toggleZen(button) {
  zenMode = !zenMode;
  localStorage.setItem('zenMode', zenMode ? '1' : '0');
  button.textContent = zenLabel();
  button.setAttribute('aria-pressed', zenMode ? 'true' : 'false');
  if (zenMode) rings.clear();
  else if (state !== 'title') rings.reset(flight); // the course resumes from the live flight, never a reset of it
  syncSpeedHidden();
  report('zen', { on: zenMode });
}
const qualityLabel = () => `${tr('menu.quality')}: ${tr(`quality.${quality.level}`)}`;
const languageLabel = () => `${tr('menu.language')}: ${languageName(LANG)}`;
function cycleLanguage() {
  LANG = LANGUAGES[(LANGUAGES.indexOf(LANG) + 1) % LANGUAGES.length];
  localStorage.setItem('lang', LANG);
  document.documentElement.lang = LANG;
  scenePicker = makeScenePicker(); // the pills' names are frozen at build, so rebuild them too
  report('lang', { lang: LANG });
  // Every label changes at once, so the whole menu rebuilds with focus kept on this button.
  showMenu(openMenu, languageLabel());
}
function cycleQuality(button) {
  const level = QUALITY_LEVELS[(QUALITY_LEVELS.indexOf(quality.level) + 1) % QUALITY_LEVELS.length];
  Object.assign(quality, { level }, levelEffects(level, device()));
  saveQuality(localStorage, level);
  renderer.setPixelRatio(quality.pixelRatio); // also resizes the drawing buffer
  applyWorldQuality();
  button.textContent = qualityLabel();
  report('quality', { quality: level });
}

const makeScenePicker = () =>
  createScenePicker(tr('scene.picker'), SCENE_ORDER.map((id) => [id, tr(SCENES[id].nameKey)]), sceneId, setScene);
let scenePicker = makeScenePicker();

// Links every shader the current scene can show, hidden or not, while a menu still covers the picture.
function warmUp() {
  renderer.compile(scene, camera);
  renderer.compile(rings.prototypes, camera, scene);
}

function setScene(id) {
  if (id === sceneId) return;
  scenePicker.select(id);
  // Save the departing scene's live clock so switching back resumes it independently.
  sceneClocks.set(sceneId, { modeId: timeModeId, dayLength: world.dayLength, phase: world.phase });
  sceneId = id;
  localStorage.setItem('scene', sceneId);
  const landed = sceneClocks.get(sceneId) ?? launchClock(SCENES[sceneId], localStorage.getItem(timeKey(sceneId)));
  timeModeId = landed.modeId;
  world.dispose();
  world = new World(scene, SCENES[sceneId], { dayLength: landed.dayLength, phase: landed.phase });
  rings.setStyle(SCENES[sceneId].rings);
  trails.dispose();
  trails = createTrails(scene, SCENES[sceneId].trail, SCENES[sceneId].trailColor);
  paintPlane(plane, SCENES[sceneId].plane);
  birds?.dispose();
  birds = SCENES[sceneId].creatures ? new Birds(scene, SCENES[sceneId].creatures) : null;
  balloons?.dispose();
  balloons = SCENES[sceneId].balloons ? new Balloons(scene) : null;
  boats?.dispose();
  boats = SCENES[sceneId].boats ? new Boats(scene, onLand) : null;
  gulls?.dispose();
  gulls = boats ? new Gulls(scene, boats, world.land) : null;
  applyWorldQuality();
  sound.setStyle(SCENES[sceneId].sound);
  spawnFlight();
  // The neighbourhood is far from wherever the old world left the plane: snap the chase camera
  // onto the spawn instead of letting it lerp back across the map. Terrain scenes keep their
  // old behaviour. (At launch the spawn runs before the camera's scratch vars exist; placeCamera(0)
  // runs there anyway once they do.)
  if (world.space) placeCamera(0);
  if (state !== 'title' && !zenMode) rings.reset(flight);
  warmUp();
  report('scene', { scene: sceneId });
}
// Cycles the current scene's time modes on the live world; fixed modes jump straight to their hour.
const timeLabel = () => modeTimeLabel(SCENES[sceneId], timeModeId, world.dayLength, LANG);
function nextTime(button) {
  const mode = nextTimeMode(SCENES[sceneId], timeModeId);
  timeModeId = mode.id;
  localStorage.setItem(timeKey(sceneId), timeModeId);
  applyTimeMode(world, mode);
  button.textContent = timeLabel();
  report('time', { time: timeModeId });
}
const musicLabel = () => `${tr('menu.music')}: ${onOff(sound.musicOn)}`;
const soundsLabel = () => `${tr('menu.sounds')}: ${onOff(sound.soundsOn)}`;
function toggleMusic(button) {
  sound.setMusic(!sound.musicOn);
  button.textContent = musicLabel();
}
function toggleSounds(button) {
  sound.setSounds(!sound.soundsOn);
  button.textContent = soundsLabel();
}
function exitApp() {
  input.motion.stop();
  if (window.webOS?.platformBack) window.webOS.platformBack();
  else window.close();
}
const timeRow = () => (hasTimeModes() ? [[timeLabel(), nextTime]] : []);
// The rows title and pause share; the rest of the settings live under Options.
const flightRows = () => [scenePicker.element, ...tiltButton(), [zenLabel(), toggleZen], [tr('menu.options'), openOptions]];
const MENUS = {
  title: () => ({
    title: 'Paper Plane',
    buttons: [[tr('menu.fly'), leaveMenu], ...flightRows()],
  }),
  pause: () => ({
    title: tr('menu.paused'),
    buttons: [[tr('menu.resume'), leaveMenu], ...flightRows(), [tr('menu.quit'), exitApp]],
  }),
  options: () => ({
    title: tr('menu.options'),
    buttons: [
      [qualityLabel(), cycleQuality], [languageLabel(), cycleLanguage], ...timeRow(),
      [pitchLabel(), togglePitch], [musicLabel(), toggleMusic], [soundsLabel(), toggleSounds],
      [tr('menu.back'), closeOptions],
    ],
  }),
};

// While flying the pointer is hidden with a transparent cursor image (LG's MrcuSensor sample does the same);
// the remote stays in pointer mode, so motion readings keep coming. Menus bring the pointer back for clicking.
function setCursorHidden(hidden) {
  document.body.style.cursor = hidden ? 'none' : '';
  window.webOSSystem?.setCursor?.(hidden ? './cursor_blank.png' : 'default');
}

// Deep Space has a single fixed time, so its Options have no Time button at all.
const hasTimeModes = () => {
  const times = SCENES[sceneId].times;
  return !times || times.length > 1;
};

// The menu on screen. Options opens over the title or the pause menu without changing `state`, so
// `state` also says where its Back button returns to.
let openMenu = 'title';
const openOptions = () => showMenu('options');
const closeOptions = () => showMenu(state, tr('menu.options'));

function showMenu(name, focusPrefix) {
  openMenu = name;
  setCursorHidden(false);
  const m = MENUS[name]();
  $('title').textContent = m.title;
  const version = $('version');
  version.textContent = name === 'title' ? appVersionText : '';
  version.hidden = !version.textContent;
  $('help').textContent = controlCopy(controlFlags(), LANG).help;
  const box = $('buttons');
  box.replaceChildren(...m.buttons.map((row) => {
    if (row === scenePicker.element) return row;
    const [label, fn] = row;
    const b = document.createElement('button');
    b.textContent = label;
    if (fn === toggleZen) b.setAttribute('aria-pressed', zenMode ? 'true' : 'false');
    b.addEventListener('click', () => fn(b));
    return b;
  }));
  $('overlay').classList.add('show');
  document.body.classList.remove('playing');
  const kept = focusPrefix && [...box.querySelectorAll('button')].find((b) => b.textContent.startsWith(focusPrefix));
  (kept ?? box.firstChild).focus();
}
function hideMenu() {
  setCursorHidden(true);
  $('overlay').classList.remove('show');
  document.activeElement?.blur();
}
const menuOpen = () => $('overlay').classList.contains('show');

let toastTimer = 0;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2200);
}

// Deep Space landmark names: one quiet label per body, projected onto the body each frame
// while playing. The trigger maths lives in landmark-reveal.js; this only moves DOM.
const landmarkLayer = $('labels');
const landmarkReveals = createReveals(SPACE_LANDMARKS);
const landmarkOffsets = SPACE_LANDMARKS.map((d) => (d.offset ? new THREE.Vector3().fromArray(d.offset) : null));
const landmarkEls = SPACE_LANDMARKS.map((def) => {
  const el = document.createElement('div');
  el.className = 'landmark';
  const dot = document.createElement('span');
  dot.className = 'dot';
  el.append(dot, def.name);
  landmarkLayer.append(el);
  return el;
});
const landmarkAt = new THREE.Vector3();
const landmarkLook = new THREE.Vector3();
// Stable references: getWorldDirection mutates landmarkLook in place, so the trigger
// input object never needs rebuilding per frame.
const landmarkCam = { pos: camera.position, lookDir: landmarkLook };
function updateLandmarks(dt) {
  if (!world.space || state !== 'play') {
    for (const r of landmarkReveals) { r.shown = false; r.t = 0; }
    for (const el of landmarkEls) el.classList.remove('show');
    return;
  }
  const look = camera.getWorldDirection(landmarkLook);
  updateReveals(landmarkReveals, dt, landmarkCam);
  // Quiet means one name at a time: of everything in view, the body closest to the
  // view centre wears the label; the rest stay silent until they take the centre.
  let best = -1;
  let bestDot = -Infinity;
  landmarkReveals.forEach((r, i) => {
    if (!r.shown) return;
    const off = landmarkOffsets[i];
    if (off) landmarkAt.copy(off);
    else landmarkAt.fromArray(SPACE_LANDMARKS[i].pos).sub(camera.position);
    const dot = landmarkAt.normalize().dot(look);
    if (dot > bestDot) { bestDot = dot; best = i; }
  });
  for (const el of landmarkEls) el.classList.remove('show');
  if (best < 0) return;
  const off = landmarkOffsets[best];
  if (off) landmarkAt.copy(camera.position).add(off);
  else landmarkAt.fromArray(SPACE_LANDMARKS[best].pos);
  landmarkAt.project(camera);
  if (landmarkAt.z > 1) return; // behind the camera
  const el = landmarkEls[best];
  el.style.transform = `translate(${((landmarkAt.x + 1) / 2) * innerWidth + 26}px, ${((1 - landmarkAt.y) / 2) * innerHeight}px) translateY(-50%)`;
  el.classList.add('show');
}

// Phone vs desktop: the primary pointer is coarse, or the device is touch-only with no fine pointer.
const touchDevice = () => matchMedia('(pointer: coarse)').matches
  || (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches);

// The control copy's view of the hardware: the Magic Remote always wins (a TV never offers tilt),
// and tilt only exists where the gyroscope is there and motion is not.
function controlFlags() {
  return {
    remote: input.motion.available,
    touch: touchDevice(),
    tilt: input.gyro.active,
    tiltAvailable: input.gyro.available && !input.motion.available,
  };
}

const tiltLabel = () => tr(input.gyro.active ? 'tilt.on' : 'tilt.enable');
function tiltButton() {
  const { touch, tiltAvailable } = controlFlags();
  return touch && tiltAvailable ? [[tiltLabel(), enableTilt]] : [];
}

async function enableTilt(button) {
  const on = await input.gyro.enable();
  button.textContent = tiltLabel();
  $('help').textContent = on ? controlCopy(controlFlags(), LANG).help : tr('tilt.denied');
}

// A menu opened with the remote's buttons leaves the remote asleep, sending no tilt. Flying off then would leave
// the plane without a pilot, so it holds still in state 'ready' until the remote wakes or an arrow key takes over.
let hold = null; // while 'ready': the menu Back returns to, when the wait began, and the settling remote
function leaveMenu() {
  const from = state;
  hideMenu();
  if (!input.motion.available || input.remoteAwake(performance.now())) {
    takeOff(from, from === 'title');
    return;
  }
  hold = { from, at: performance.now(), settle: createSettle() };
  state = 'ready';
}
function takeOff(from, centre) {
  if (centre) input.recentre();
  if (from === 'title' && !zenMode) rings.reset(flight); // Zen flies ring-free: nothing to lay out on start
  state = 'play';
  document.body.classList.add('playing');
  if (centre) toast(controlCopy(controlFlags(), LANG).start);
  if (from === 'title') report('start');
}
function endHold(by) {
  report('hold', { by, ms: Math.round(performance.now() - hold.at) });
  takeOff(hold.from, by === 'remote');
}
function cancelHold() {
  state = hold.from;
  showMenu(state);
}
function pause() {
  state = 'pause';
  showMenu('pause');
}
input.on('ok', () => {
  if (menuOpen()) {
    const el = document.activeElement;
    (el?.tagName === 'BUTTON' ? el : $('buttons').firstChild)?.click();
    return;
  }
  if (state === 'play') { input.recentre(); toast(tr('toast.recentred')); }
});
input.on('back', () => {
  if (menuOpen() && openMenu === 'options') closeOptions();
  else if (state === 'play') pause();
  else if (state === 'ready') cancelHold();
  else if (state === 'pause') leaveMenu();
  else exitApp();
});
addEventListener('keydown', (e) => {
  if (state === 'ready' && !e.repeat && e.key.startsWith('Arrow')) endHold('keys');
});
// Up/Down treat the picker as one row and enter it at the selected scene.
addEventListener('keydown', (e) => {
  if (!menuOpen() || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
  e.preventDefault();
  const el = document.activeElement;
  const picker = scenePicker.element;
  const row = picker.contains(el) ? picker : el;
  const box = $('buttons');
  const next = row.parentElement !== box ? box.firstElementChild
    : e.key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling;
  (next === picker ? picker.querySelector('[aria-pressed="true"]') : next)?.focus();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (state === 'play') pause();
    else if (state === 'ready') cancelHold();
    input.motion.stop();
    sound.suspend();
    skipFrameSample = true;
  } else {
    input.motion.start();
    sound.start();
  }
});

// ---------------------------------------------------------------- loop
const camTarget = new THREE.Vector3();
const look = new THREE.Vector3();
const projected = new THREE.Vector3();
function placeCamera(dt) {
  const h = flight.heading;
  camTarget.set(flight.x + Math.sin(h) * 17, flight.y + 5.5 - Math.sin(flight.pitch) * 6, flight.z + Math.cos(h) * 17);
  if (dt === 0) camera.position.copy(camTarget);
  else camera.position.lerp(camTarget, 1 - Math.exp(-4 * dt));
  look.set(flight.x - Math.sin(h) * 12, flight.y + 1.5 + Math.sin(flight.pitch) * 8, flight.z - Math.cos(h) * 12);
  camera.lookAt(look);
  camera.rotateZ(-flight.bank * 0.35);
  const fov = 56 + ((flight.speed - FLIGHT.minSpeed) / (FLIGHT.maxSpeed - FLIGHT.minSpeed)) * 14;
  if (Math.abs(fov - camera.fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
}

const hudCache = {};
function setText(id, text) {
  if (hudCache[id] === text) return;
  hudCache[id] = text;
  $(id).textContent = text;
}

// The text stays while the note fades out.
let hintKey = null;
function showHint(key) {
  if (key === hintKey) return;
  hintKey = key;
  if (key) $('hint').textContent = tr(key);
  $('hint').classList.toggle('show', !!key);
}

const speedFade = createSpeedFade(flight.speed);
let speedOpacity = -1;
function syncSpeedHidden() {
  $('speed').style.display = zenMode ? 'none' : '';
}
function updateHud(dt) {
  const speedNorm = (flight.speed - FLIGHT.minSpeed) / (FLIGHT.maxSpeed - FLIGHT.minSpeed);
  $('speedFill').style.width = `${speedNorm * 100}%`;
  const wanted = stepSpeedFade(speedFade, flight.speed, dt);
  if (wanted !== speedOpacity) {
    speedOpacity = wanted;
    $('speed').style.opacity = wanted;
  }
  if (state === 'ready') showHint(hold.settle.wokeAt === null ? 'hint.wake' : null);
  else showHint(state === 'play' && input.stalled ? 'hint.stalled' : null);

  const ring = rings.current;
  const arrow = $('arrow');
  if (state !== 'play' || zenMode || !ring) { arrow.style.display = 'none'; return; }
  projected.copy(ring.position).project(camera);
  const behind = projected.z > 1;
  if (!behind && Math.abs(projected.x) < 0.9 && Math.abs(projected.y) < 0.85) { arrow.style.display = 'none'; return; }
  let x = projected.x;
  let y = projected.y;
  if (behind) { x = -x; y = -y; }
  const angle = Math.atan2(y, x);
  arrow.style.display = 'block';
  arrow.style.left = `${50 + Math.cos(angle) * 42}%`;
  arrow.style.top = `${50 - Math.sin(angle) * 38}%`;
  arrow.style.transform = `translate(-50%, -50%) rotate(${-angle}rad)`;
}

const terrain = { floor: -Infinity, clear: -Infinity };

let last = performance.now();
let frames = 0;
let fpsAt = last;
let fps = 0;
const frameStats = createFrameStats();
// The first interval after the app was hidden spans the whole absence, which is not a slow frame.
let skipFrameSample = false;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  if (!skipFrameSample) frameStats.add(now - last);
  skipFrameSample = false;
  last = now;
  input.update(now);
  if (state === 'ready' && stepSettle(hold.settle, input.remoteAwake(now), input.tilt?.pitchUp, now)) endHold('remote');
  const held = state === 'pause' || state === 'ready';
  if (!held) {
    // Deep Space has no terrain to avoid: the shared step runs bare, then the bodies nudge the plane off.
    stepFlight(flight, state === 'play' ? input : idleControls(now / 1000), dt, world.space ? null : world.terrainAhead(flight, terrain));
    world.pushOutOfSpires(flight);
    if (world.space) nudgeOffSpaceBodies(flight, world.space.bodies, dt);
  }
  plane.position.set(flight.x, flight.y, flight.z);
  plane.rotation.set(flight.pitch, flight.heading, -flight.bank, 'YXZ');
  // No ground and no water in Deep Space: nothing for the blob shadow to sit on, and no
  // stale disc left over from the last world's low flight.
  if (!world.space) {
    const groundAt = (x, z) => {
      const g = world.groundHeight(x, z);
      return g > -Infinity ? g : 0;
    };
    const alt = flight.y - groundAt(flight.x, flight.z);
    shadow.visible = alt < 26;
    shadow.scale.setScalar(0.6 + alt / 45);
    // Over land the disc clears the highest point under its footprint (facets rise above
    // a single sample); over water it rides the wave, whose crests run ~2.6 units high.
    let surface;
    if (groundAt(flight.x, flight.z) > 0) {
      surface = groundAt(flight.x, flight.z);
      const r = 1.1 * shadow.scale.x * 0.6;
      for (const [ox, oz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
        surface = Math.max(surface, groundAt(flight.x + ox, flight.z + oz));
      }
    } else {
      surface = waterHeight(flight.x, flight.z, world.time.value);
    }
    shadow.position.set(flight.x, surface + 0.4, flight.z);
    shadow.material.opacity = 0.3 * Math.max(0, 1 - alt / 26);
  } else shadow.visible = false;
  plane.material.emissiveIntensity = 0.3 + 0.7 * world.daylight;

  // Zen Mode: no gate checks and no chime — the rings are not in the scene to fly through.
  if (!zenMode && state === 'play' && rings.update(plane.position, dt, now / 1000)) sound.chime();
  // No wind in Deep Space: the layer fades down to its idle level on switch; the music stays.
  sound.wind((flight.speed - FLIGHT.minSpeed) / (FLIGHT.maxSpeed - FLIGHT.minSpeed), Math.abs(flight.bank) / FLIGHT.maxBank, !held && !world.space);

  trails.update(plane);
  placeCamera(dt);
  updateLandmarks(dt);
  world.update(dt, camera, plane.position);
  birds?.update(dt, plane.position);
  balloons?.update(dt, plane.position);
  boats?.update(dt, plane.position);
  gulls?.update(dt, plane.position);
  renderer.render(scene, camera);
  updateHud(dt);

  frames++;
  if (now - fpsAt >= 1000) {
    fps = Math.round((frames * 1000) / (now - fpsAt));
    frames = 0;
    fpsAt = now;
    if (debug) setText('fps', `${fps} fps · ${renderer.info.render.calls} calls · ${Math.round(renderer.info.render.triangles / 1000)}k tris · ${input.source}`);
  }
}

setInterval(() => report('status', {
  state, scene: sceneId, fps, source: input.source, stalled: input.stalled, antialias, quality: quality.level, phase: +world.phase.toFixed(3),
  calls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
  // Since the last report: p95 frame time in ms, frames over 16.7 ms and over 33.3 ms, and frames seen.
  ...frameStats.take(),
  bank: +input.bank.toFixed(2), pitch: +input.pitch.toFixed(2), throttle: +input.throttle.toFixed(2),
}), 5000);

if (debug) window.__game = {
  flight, rings, input, camera, sound, quality,
  get world() { return world; },
  get birds() { return birds; },
  get boats() { return boats; },
  get gulls() { return gulls; },
  state: () => ({ state }),
};
report('launch', { launch, ua: navigator.userAgent, antialias, quality: quality.level, scene: sceneId });
placeCamera(0);
syncSpeedHidden();
showMenu('title');
warmUp();
requestAnimationFrame(frame);
