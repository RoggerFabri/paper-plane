// The world of one scene: gradient sky with sun and moon, wave-animated water, distant mountain bands, stars and
// shooting stars, clouds, and either endless islands on tiles (island scenes) or continuous land with lakes
// and props on tiles (land scenes), all following the player. Deep Space is the exception (def.space): no
// sky, water or terrain at all — one fixed light over the art's backdrop and bodies (see buildSpace).
// Budget from the G3 probe: ~1,000 draw calls and ~80k triangles hold 60 fps; this stays well under.
import * as THREE from 'three';
import { createLook, sampleLook, sunDirection, settingPhase } from './daynight.js';
import { createDeepSpace } from './deep-space.js';
import { ShootingStars } from './meteors.js';
import { heightField, sampleField } from './terrain.js';
import { rng, hash2, cloudGeometry } from './geometry.js';
import { blobShape, blobPose } from './blobs.js';
import { islandGeometry, largeIslandGeometry, shoreProfile } from './landscape.js';
import { Coast } from './coast.js';
import { Landmass } from './landmass.js';
import { OCEAN_SIZE, OCEAN_CELLS, WATER_STEP, waveShader } from './water.js';

// Only clusters within the fade range leave the opaque pass for alpha blending.
const CLOUD_FADE_NEAR = 35;
const CLOUD_FADE_FAR = 170;
const CLOUD_FADE_NEAR_SQ = CLOUD_FADE_NEAR ** 2;
const CLOUD_FADE_FAR_SQ = CLOUD_FADE_FAR ** 2;

// Clouds farther from the camera than this become plain puffs. It is a world distance, not a tile ring: the
// ring the other props use is off the grid at High. Low quality brings it closer.
export const CLOUD_LOD_DISTANCE = 900;
// A cloud changes detail only once it is this far past the threshold, so it cannot flicker on the boundary.
export const LOD_BAND = 50;

// Whether an instance `distance` away takes the far variant. wasFar is its previous choice, if it had one.
export function isFar(distance, wasFar, threshold, band = LOD_BAND) {
  if (wasFar === undefined) return distance > threshold;
  return distance > (wasFar ? threshold - band : threshold + band);
}

function skyDome(sunDir) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      zenith: { value: new THREE.Color() },
      horizon: { value: new THREE.Color() },
      below: { value: new THREE.Color() },
      sunColor: { value: new THREE.Color() },
      sunDir: { value: sunDir },
      moonDir: { value: new THREE.Vector3() },
      moonLevel: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;
        // On the far plane: behind everything, including the terrain corners that lie beyond the dome.
        gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 zenith, horizon, below, sunColor, sunDir, moonDir;
      uniform float moonLevel;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 col = d.y > 0.0 ? mix(horizon, zenith, pow(d.y, 0.5)) : mix(horizon, below, pow(-d.y, 0.35));
        float s = max(dot(d, sunDir), 0.0);
        col += sunColor * (pow(s, 900.0) * 3.0 + pow(s, 40.0) * 0.35 + pow(s, 6.0) * 0.18);
        // Uniform branch: the TV's GPU is fill-bound, so skip the moon on every pixel while it's down.
        if (moonLevel > 0.001) {
          float m = max(dot(d, moonDir), 0.0);
          col += vec3(0.85, 0.9, 1.0) * moonLevel * (smoothstep(0.9993, 0.9996, m) * 0.9 + pow(m, 60.0) * 0.12);
        }
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(2300, 32, 16), material);
  // After every other opaque mesh, so the depth test skips the pixels they cover: the TV's GPU is fill-bound.
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  return mesh;
}

// A narrow translucent arc behind the mountains, not another full-screen sky pass.
function rainbowArc() {
  const palette = [0x9664ed, 0x9664ed, 0x658aff, 0x43dee7, 0x66ed96, 0xffeb69, 0xff9a57, 0xff5478, 0xff5478];
  const segments = 48;
  const geo = new THREE.RingGeometry(685, 773, segments, palette.length - 1, 0, Math.PI);
  const colors = new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 4), 4);
  for (let j = 0; j < palette.length; j++) {
    const { r, g, b } = new THREE.Color(palette[j]);
    const alpha = j === 0 || j === palette.length - 1 ? 0 : 1;
    for (let i = 0; i <= segments; i++) colors.setXYZW(j * (segments + 1) + i, r, g, b, alpha);
  }
  geo.setAttribute('color', colors);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, fog: false,
  }));
  mesh.renderOrder = -1;
  return mesh;
}

// A band of jagged peaks around the horizon, lit like haze. Two bands give a little parallax.
function mountainBand(radius, minH, maxH, [top, bottom], seed) {
  const rand = rng(seed);
  const segments = 140;
  const phases = [rand() * 6, rand() * 6, rand() * 6];
  const positions = [];
  const colors = [];
  const cTop = new THREE.Color(top);
  const cBottom = new THREE.Color(bottom);
  const height = (i) => {
    const a = (i / segments) * Math.PI * 2;
    const n = 0.5 + 0.25 * Math.sin(a * 3 + phases[0]) + 0.15 * Math.sin(a * 7 + phases[1]) + 0.1 * Math.sin(a * 17 + phases[2]);
    return minH + (maxH - minH) * Math.max(0, Math.min(1, n + (rand() - 0.5) * 0.25));
  };
  const hs = Array.from({ length: segments + 1 }, (_, i) => height(i % segments));
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const p = (a, y) => [Math.cos(a) * radius, y, Math.sin(a) * radius];
    const quad = [p(a0, -60), p(a1, -60), p(a1, hs[i + 1]), p(a0, -60), p(a1, hs[i + 1]), p(a0, hs[i])];
    for (const v of quad) {
      positions.push(...v);
      const c = cBottom.clone().lerp(cTop, Math.max(0, v[1]) / maxH);
      colors.push(c.r, c.g, c.b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
  mesh.frustumCulled = false;
  return mesh;
}

// A dome of faint stars above the horizon; fades in at night.
function starField() {
  const rand = rng(99);
  const positions = [];
  while (positions.length < 700 * 3) {
    const v = new THREE.Vector3(rand() * 2 - 1, rand(), rand() * 2 - 1);
    if (v.lengthSq() > 1 || v.y < 0.06) continue;
    v.normalize().multiplyScalar(2100);
    positions.push(v.x, v.y, v.z);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false,
  }));
  points.frustumCulled = false;
  points.visible = false;
  return points;
}

function ocean(time, coast) {
  const geo = new THREE.PlaneGeometry(OCEAN_SIZE, OCEAN_SIZE, OCEAN_CELLS, OCEAN_CELLS);
  geo.rotateX(-Math.PI / 2);
  const material = new THREE.MeshLambertMaterial({ flatShading: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\n${waveShader}`,
    );
    coast?.shade(shader, true);
  };
  if (coast) material.customProgramCacheKey = () => 'island-ocean';
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  return mesh;
}

// Seconds a ring-limited prop takes to rise from nothing once the player gets close enough to unlock it.
export const GROW = 1.2;
const growEase = (t) => 1 - (1 - Math.min(1, t / GROW)) ** 3;
const growScale = new THREE.Vector3();

// World units added around every instance's bounding sphere before it is tested against the view.
const CULL_MARGIN = 10;

// A variant's bounding sphere in its own space, covering all the given geometries (its near and far shapes) and
// what the shaders move: swaying tips lean, and vertices with a pivot turn about the hub at (0, pivot).
export function propBounds(geometries) {
  const box = new THREE.Box3();
  for (const geo of geometries) {
    geo.computeBoundingBox();
    box.union(geo.boundingBox);
  }
  const center = box.getCenter(new THREE.Vector3());
  let radius = 0;
  for (const geo of geometries) {
    const { position, sway, pivot } = geo.attributes;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const hub = pivot?.getX(i) ?? 0;
      let reach = hub > 0
        ? Math.hypot(Math.hypot(center.x, center.y - hub) + Math.hypot(x, y - hub), z - center.z)
        : Math.hypot(x - center.x, y - center.y, z - center.z);
      // The wind shader adds sway on x and 0.6 of it on z.
      if (sway) reach += Math.abs(sway.getX(i)) * Math.hypot(1, 0.6);
      radius = Math.max(radius, reach);
    }
  }
  return new THREE.Sphere(center, radius);
}

// Instanced props on a tile grid around the player; tiles are seeded by coordinates, so the world is stable.
// far: { variants, ring } or { variants, distance }: cheaper variants, one per variant, same layout. With `ring`
// they stand in tiles that many or more tiles away (deep in the haze) and setLodMul scales the ring; with
// `distance` each instance takes them by its own distance from the eye and setLodMul can only shorten that.
// An item with a `ring` is only drawn in tiles at most that many tiles away, and one that gets unlocked as the
// player closes in grows in over GROW seconds (see tick).
// decal: { geometry, material, ring, capacity, pose(item) }: one more instanced mesh under the props in tiles at most
// `ring` tiles away. pose gives an item's { position, rotation, scale } in it, or null for none; a decal is culled,
// uploaded and grown along with its prop.
// update and tick keep what is placed; draw copies it into the instance buffers the GPU reads.
export class TiledProps {
  constructor(parent, { tileSize, radius, salt, variants, material, place, far = null, decal = null, capacity = (radius * 2 + 1) ** 2 * 3 }) {
    Object.assign(this, { tileSize, radius, salt, place });
    const instance = (geo) => {
      const m = new THREE.InstancedMesh(geo, material, capacity);
      m.count = 0;
      m.frustumCulled = false; // draw culls instance by instance
      parent.add(m);
      return m;
    };
    this.meshes = variants.map(instance);
    this.farMeshes = far ? far.variants.map(instance) : this.meshes;
    this.farRing = far?.ring ?? Infinity;
    this.farDistance = far?.distance ?? null;
    this.bounds = variants.map((geo, i) => propBounds(far ? [geo, far.variants[i]] : [geo]));
    // Per mesh, the slots [from, to) the current draw rewrote.
    const batch = (mesh) => ({ mesh, from: Infinity, to: 0 });
    this.batches = this.meshes.map(batch);
    this.farBatches = far ? this.farMeshes.map(batch) : this.batches;
    this.allBatches = far ? [...this.batches, ...this.farBatches] : [...this.batches];
    this.decal = decal;
    this.decalMesh = null;
    if (decal) {
      this.decalMesh = new THREE.InstancedMesh(decal.geometry, decal.material, decal.capacity);
      this.decalMesh.count = 0;
      this.decalMesh.frustumCulled = false;
      // Before the other transparent meshes: it lies on the ground, behind whatever fades in front of it.
      this.decalMesh.renderOrder = -0.5;
      parent.add(this.decalMesh);
      this.decalBatch = batch(this.decalMesh);
      this.decalBounds = propBounds([decal.geometry]);
      this.allBatches.push(this.decalBatch);
    }
    this.lodMul = 1;
    this.centre = null;
    this.items = []; // what is currently placed: { variant, position, angle, scale }, for ground queries
    this.placed = []; // the same and the decals, for drawing: { bounds, position, offset (into matrices), sphere, batch, farBatch, far }
    this.matrices = new Float32Array(capacity * 16);
    this.ringKeys = new Set(); // the ring-limited items in that placement
    this.growing = []; // those still rising; their items entry's scale follows what is drawn
  }

  setLodMul(mul) {
    if (mul === this.lodMul) return;
    this.lodMul = mul;
    this.centre = null; // place the tiles again on the next update
  }

  update(x, z) {
    const cx = Math.floor(x / this.tileSize);
    const cz = Math.floor(z / this.tileSize);
    if (this.centre && this.centre[0] === cx && this.centre[1] === cz) return;
    // Nothing grows on a first placement or a rebuild (centre reset): it all stands at full size.
    const shown = this.centre && this.ringKeys;
    const ages = new Map(shown ? this.growing.map((g) => [g.key, g.t]) : []);
    this.ringKeys = new Set();
    this.growing = [];
    this.centre = [cx, cz];
    this.items = [];
    // With distance detail, instances that stay keep theirs: a tile crossing does not undo the hysteresis.
    const detail = (position) => `${position.x},${position.z}`;
    const wasFar = this.farDistance === null ? null : new Map(this.placed.map((p) => [detail(p.position), p.far]));
    this.placed = [];
    const matrix = new THREE.Matrix4();
    for (let tz = cz - this.radius; tz <= cz + this.radius; tz++) {
      for (let tx = cx - this.radius; tx <= cx + this.radius; tx++) {
        const rand = rng(hash2(tx, tz, this.salt));
        const ring = Math.max(Math.abs(tx - cx), Math.abs(tz - cz));
        const batches = ring >= this.farRing * this.lodMul ? this.farBatches : this.batches;
        for (const item of this.place(rand, tx * this.tileSize, tz * this.tileSize, this.tileSize)) {
          if (item.ring !== undefined && ring > item.ring) continue;
          const placed = { variant: item.variant, position: item.position, scale: item.scale, angle: 2 * Math.atan2(item.rotation.y, item.rotation.w) };
          this.items.push(placed);
          const record = {
            bounds: this.bounds[item.variant], position: item.position, offset: this.placed.length * 16, sphere: new THREE.Sphere(),
            batch: batches[item.variant],
            farBatch: wasFar && this.farBatches[item.variant],
            far: wasFar?.get(detail(item.position)),
          };
          this.placed.push(record);
          let under = null;
          const pose = this.decal && ring <= this.decal.ring ? this.decal.pose(item) : null;
          if (pose) {
            under = {
              ...pose,
              record: { bounds: this.decalBounds, position: pose.position, offset: this.placed.length * 16, sphere: new THREE.Sphere(), batch: this.decalBatch },
            };
            this.placed.push(under.record);
          }
          if (item.ring !== undefined) {
            const key = `${item.variant}:${Math.round(item.position.x)}:${Math.round(item.position.z)}`;
            this.ringKeys.add(key);
            const t = shown ? ages.get(key) ?? (shown.has(key) ? GROW : 0) : GROW;
            if (t < GROW) {
              placed.scale = new THREE.Vector3();
              const grow = { key, t, placed, full: item.scale, rotation: item.rotation, record, under };
              this.growing.push(grow);
              this.placeGrowing(grow, matrix);
              continue;
            }
          }
          this.store(record, matrix.compose(item.position, item.rotation, item.scale));
          if (under) this.store(under.record, matrix.compose(under.position, under.rotation, under.scale));
        }
      }
    }
  }

  // Keeps an instance's matrix and the sphere it is culled by.
  store(record, matrix) {
    if (record.offset + 16 > this.matrices.length) {
      const bigger = new Float32Array(this.matrices.length * 2);
      bigger.set(this.matrices);
      this.matrices = bigger;
    }
    matrix.toArray(this.matrices, record.offset);
    record.sphere.copy(record.bounds).applyMatrix4(matrix);
    record.sphere.radius += CULL_MARGIN;
  }

  placeGrowing({ t, placed, full, rotation, record, under }, matrix) {
    const ease = growEase(t);
    placed.scale.copy(full).multiplyScalar(ease);
    this.store(record, matrix.compose(placed.position, rotation, placed.scale));
    if (under) this.store(under.record, matrix.compose(under.position, under.rotation, growScale.copy(under.scale).multiplyScalar(ease)));
  }

  // Advances the props still growing in.
  tick(dt) {
    if (!this.growing.length) return;
    const matrix = new THREE.Matrix4();
    let left = 0;
    for (const grow of this.growing) {
      grow.t += dt;
      this.placeGrowing(grow, matrix);
      if (grow.t < GROW) this.growing[left++] = grow;
    }
    this.growing.length = left;
  }

  // Packs the instances the frustum can see to the front of their meshes' buffers, choosing the detail by the
  // distance from `eye` where the props ask for it. Without a frustum everything placed is drawn. Only the slots
  // whose content changed are uploaded.
  draw(frustum = null, eye = null) {
    const threshold = this.farDistance * Math.min(1, this.lodMul);
    for (const batch of this.allBatches) {
      batch.mesh.count = 0;
      batch.from = Infinity;
      batch.to = 0;
    }
    const source = this.matrices;
    for (const p of this.placed) {
      if (p.farBatch && eye) p.far = isFar(eye.distanceTo(p.position), p.far, threshold);
      if (frustum && !frustum.intersectsSphere(p.sphere)) continue;
      const batch = p.far ? p.farBatch : p.batch;
      const slot = batch.mesh.count++;
      const drawn = batch.mesh.instanceMatrix.array;
      let changed = false;
      for (let i = slot * 16, j = p.offset, end = i + 16; i < end; i++, j++) {
        if (drawn[i] === source[j]) continue;
        drawn[i] = source[j];
        changed = true;
      }
      if (!changed) continue;
      batch.from = Math.min(batch.from, slot);
      batch.to = slot + 1;
    }
    for (const { mesh, from, to } of this.allBatches) {
      if (!to) continue;
      mesh.instanceMatrix.addUpdateRange(from * 16, (to - from) * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

const yRotation = (rand) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI * 2);
const UP = new THREE.Vector3(0, 1, 0);

export class World {
  // def: a scene from scenes.js. dayLength: seconds for a full day; phase: time of day in [0, 1)
  // (0 sunrise, 0.25 noon, 0.5 sunset, 0.75 midnight). A def with space: true (Deep Space) skips the
  // sky, terrain and weather entirely; see buildSpace.
  constructor(scene, def, { dayLength = 600, phase = settingPhase(0.2) } = {}) {
    this.scene = scene;
    this.def = def;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.time = { value: 0 };
    this.night = { value: 0 };
    this.dayLength = dayLength;
    this.phase = phase;
    this.look = createLook();
    this.sunDir = new THREE.Vector3();
    this.moonDir = new THREE.Vector3();
    this.frustum = new THREE.Frustum();
    this.viewProjection = new THREE.Matrix4();
    this.daylight = 1;
    scene.background = new THREE.Color();
    if (def.space) {
      this.buildSpace();
      return;
    }
    scene.fog = new THREE.Fog(0xffffff, 350, 1500);

    this.hemi = new THREE.HemisphereLight();
    this.sun = new THREE.DirectionalLight();
    this.sky = skyDome(this.sunDir);
    if (def.rainbow) {
      this.rainbow = rainbowArc();
      this.root.add(this.rainbow);
    }
    this.stars = starField();
    this.far = mountainBand(2000, 90, 300, def.mountains.far, 7);
    this.near = mountainBand(1700, 50, 190, def.mountains.near, 11);
    this.meteors = new ShootingStars(this.root);
    this.root.add(this.hemi, this.sun, this.sun.target, this.sky, this.stars, this.far, this.near);

    const solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    // Props with a sway weight (lollipops, little canes) lean in the wind, each instance in its own phase.
    // Parts with a glow weight (house and castle windows) light up warm yellow at night.
    solid.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.time;
      shader.uniforms.uNight = this.night;
      shader.vertexShader = `attribute float sway;\nattribute float glow;\nvarying float vGlow;\nuniform float uTime;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float ph = uTime * 1.6;
        #ifdef USE_INSTANCING
          ph += (instanceMatrix[3].x + instanceMatrix[3].z) * 0.013;
        #endif
        transformed.x += sway * sin(ph);
        transformed.z += sway * 0.6 * cos(ph * 0.8);
        vGlow = glow;`,
      );
      shader.fragmentShader = `uniform float uNight;\nvarying float vGlow;\n${shader.fragmentShader}`.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vec3(1.0, 0.78, 0.42) * vGlow * uNight * 1.6;',
      );
      this.coast?.shade(shader, false);
    };
    if (def.ground) this.buildLand(solid);
    else this.buildIslands(solid);
    this.ocean = ocean(this.time, this.coast);
    this.root.add(this.ocean);
    this.cloudMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0xffffff });
    // Collapse near instances to zero-area triangles in the opaque pass. The original
    // geometry is drawn separately with fractional opacity by updateNearClouds().
    this.cloudMaterial.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 cloudCentre = (modelMatrix * instanceMatrix[3]).xyz;
          vec3 toCamera = cameraPosition - cloudCentre;
          if (dot(toCamera, toCamera) < ${CLOUD_FADE_FAR_SQ.toFixed(1)}) transformed = vec3(0.0);
        #endif`,
      );
    };
    // Keeps this modified program from sharing a cache key with the other lambert materials.
    this.cloudMaterial.customProgramCacheKey = () => 'cloud-collapse';
    // Pooled transparent meshes for near clusters; created on first need, then reused (no per-frame
    // allocation once warm). Each entry keeps one cloned material for its whole life. The first is
    // made below, hidden, so its shader is compiled with the rest of the world's.
    this.cloudPool = [];
    this.clouds = new TiledProps(this.root, {
      tileSize: 380, radius: 3, salt: 2, material: this.cloudMaterial,
      variants: [3, 17, 29, 41, 53, 67].map((seed) => cloudGeometry(seed, def.clouds)),
      far: { variants: [3, 17, 29, 41, 53, 67].map((seed) => cloudGeometry(seed, def.clouds, 0)), distance: CLOUD_LOD_DISTANCE },
      place(rand, x0, z0, size) {
        const items = [];
        const n = 1 + Math.floor(rand() * 3);
        for (let i = 0; i < n; i++) {
          const s = 10 + rand() * 18;
          items.push({
            variant: Math.floor(rand() * 3),
            position: new THREE.Vector3(x0 + rand() * size, 90 + rand() * 140, z0 + rand() * size),
            rotation: yRotation(rand),
            scale: new THREE.Vector3(s, s * (0.55 + rand() * 0.3), s),
          });
        }
        return items;
      },
    });
    this.addNearCloud();
    this.applyTimeOfDay();
  }

  // Deep Space: the art's backdrop and bodies under one fixed light. No fog, no sky dome, no water, no
  // terrain, no weather and no clock: daylight stays 1 and the phase never moves. The backdrop itself
  // follows the camera in update(); the bodies keep their world coordinates.
  buildSpace() {
    this.scene.background.set(0x040614);
    // The scene is shared between worlds: a terrain world's fog would still hang over the
    // plane and the gates after a switch, so the space path clears it explicitly.
    this.scene.fog = null;
    this.space = createDeepSpace(this.root);
    this.hemi = new THREE.HemisphereLight(0x8ea6cf, 0x1b2334, 0.9);
    this.sun = new THREE.DirectionalLight(0xe8efff, 1.6);
    // A directional light aims from its position at its target's, so both stay put for ever.
    this.sun.position.set(170, 260, 120);
    this.root.add(this.hemi, this.sun, this.sun.target);
  }

  // Land scene: the following terrain mesh, plus props on tiles standing on it.
  buildLand(solid) {
    const { ground } = this.def;
    this.landmass = new Landmass(this.root, ground);
    const { variants, footprints, spires, kinds } = ground.props();
    this.spireVariants = new Set(spires);
    const [mill] = kinds.mill;
    // Cover the full swept area even when the blades are between their initial positions.
    const sweep = new THREE.BoxGeometry(0.95, 1, 0.6).translate(0, 0.5, 0);
    this.fields = variants.map((geo, i) => (this.spireVariants.has(i) ? null : heightField(i === mill ? sweep : geo)));
    const height = (x, z) => ground.height(x, z);
    this.land = new TiledProps(this.root, {
      tileSize: 420, radius: 3, salt: 1, material: solid, variants, capacity: 600,
      place: (rand, x0, z0, size) => ground.place(rand, x0, z0, size, height),
      // Contact shadows within a tile of the player; further out the haze hides them.
      decal: {
        ...blobShape(), ring: 1, capacity: 1200,
        pose: ({ variant, position, scale }) =>
          (footprints[variant] ? blobPose(position.x, position.z, footprints[variant] * scale.x, height) : null),
      },
    });
    const pinwheel = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    pinwheel.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.time;
      shader.vertexShader = `attribute float pivot;\nuniform float uTime;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        if (pivot > 0.0) {
          float angle = uTime * 0.85 + instanceMatrix[3].x * 0.03;
          float c = cos(angle), s = sin(angle);
          vec2 hub = vec2(0.0, pivot);
          transformed.xy = hub + mat2(c, s, -s, c) * (transformed.xy - hub);
        }`,
      );
    };
    this.land.meshes[mill].material = pinwheel;
  }

  // Island scene: small and big islands on tiles over open water.
  buildIslands(solid) {
    const { kit, layout } = this.def;
    // The outermost ring of tiles (1,260+ units away, mostly fogged) gets islands without trees and props.
    const landVariants = (props) => [
      islandGeometry(11, kit, null, { props }), islandGeometry(23, kit, null, { props, twin: true }), islandGeometry(37, kit, null, { props }), // 0-2: wild
      islandGeometry(52, kit, { houses: [1, 2], barn: true }, { props }), // 3: farm
      islandGeometry(67, kit, { houses: [3, 4], barn: false }, { props, twin: true }), // 4: village
      largeIslandGeometry(101, kit, { props }), largeIslandGeometry(202, kit, { props }), largeIslandGeometry(303, kit, { props }), // 5-7: big
    ];
    const near = landVariants(true);
    solid.customProgramCacheKey = () => 'island-shade';
    this.fields = near.map(geo => heightField(geo));
    const [bigMin, bigMax] = layout.bigRadius;
    this.land = new TiledProps(this.root, {
      tileSize: 420, radius: 3, salt: 1, material: solid,
      variants: near,
      far: { variants: landVariants(false), ring: 3 },
      place(rand, x0, z0, size) {
        const items = [];
        // A share of the tiles hold one big island and nothing else.
        if (rand() < layout.bigChance) {
          const r = bigMin + rand() * (bigMax - bigMin);
          items.push({
            variant: 5 + Math.floor(rand() * 3),
            position: new THREE.Vector3(x0 + size * (0.3 + rand() * 0.4), -1, z0 + size * (0.3 + rand() * 0.4)),
            rotation: yRotation(rand),
            scale: new THREE.Vector3(r, r * (0.36 + rand() * 0.14), r * (0.85 + rand() * 0.15)),
          });
          return items;
        }
        // Leave open channels between the islands for low flights.
        const n = rand() < 0.4 ? 0 : rand() < 0.8 ? 1 : 2;
        for (let i = 0; i < n; i++) {
          const r = 28 + rand() * 45;
          const scale = new THREE.Vector3(r, r * (0.7 + rand() * 0.5), r);
          items.push({
            variant: rand() < 0.5 ? 3 + Math.floor(rand() * 2) : Math.floor(rand() * 3),
            position: new THREE.Vector3(x0 + rand() * size, -1, z0 + rand() * size),
            rotation: yRotation(rand),
            scale,
          });
        }
        return items;
      },
    });
    this.coast = new Coast(this.land, near.map(shoreProfile));
  }

  // Applies the graphics quality to the live world: far-variant distance and the share of stars and belt rocks.
  setQuality({ lodMul, density }) {
    if (this.space) {
      this.space.setDensity(density);
      return;
    }
    this.land.setLodMul(lodMul);
    this.clouds.setLodMul(lodMul);
    this.stars.geometry.setDrawRange(0, Math.floor(this.stars.geometry.attributes.position.count * density));
  }

  // Height of the land (world y) at (x, z): the terrain (land scenes) and the islands or props placed around the
  // player; -Infinity over open water in island scenes and everywhere in Deep Space.
  groundHeight(x, z) {
    if (this.space) return -Infinity;
    let best = this.landmass ? this.landmass.height(x, z) : -Infinity;
    for (const it of this.land.items) {
      const field = this.fields[it.variant];
      if (!field) continue;
      const dx = x - it.position.x;
      const dz = z - it.position.z;
      const reach = Math.max(it.scale.x, it.scale.z) * field.extent;
      if (dx * dx + dz * dz > reach * reach) continue;
      // Undo the instance's Y rotation and scale to get unit-space coordinates.
      const c = Math.cos(it.angle);
      const s = Math.sin(it.angle);
      const h = sampleField(field, (c * dx - s * dz) / it.scale.x, (s * dx + c * dz) / it.scale.z);
      if (h > -Infinity) best = Math.max(best, h * it.scale.y + it.position.y);
    }
    return best;
  }

  // Sample the next 1.8 seconds of flight so the plane starts climbing before a hill.
  terrainAhead(flight, out) {
    const here = this.groundHeight(flight.x, flight.z);
    const vx = -Math.sin(flight.heading) * flight.speed;
    const vz = -Math.cos(flight.heading) * flight.speed;
    let ahead = here;
    for (const t of [0.3, 0.7, 1.2, 1.8]) {
      ahead = Math.max(ahead, this.groundHeight(flight.x + vx * t, flight.z + vz * t));
    }
    out.floor = here + 4;
    out.clear = ahead + 10;
    return out;
  }

  // Moves point p ({ x, y, z }) sideways out of any spire it is inside of, by the scene's spire profile.
  pushOutOfSpires(p, margin = 5) {
    if (!this.def.spire) return;
    const { radiusAt } = this.def.spire;
    for (const it of this.land.items) {
      if (!this.spireVariants.has(it.variant)) continue;
      const k = (p.y - it.position.y) / it.scale.y;
      if (k > 1.1) continue;
      const radius = it.scale.x * radiusAt(k) + margin;
      const dx = p.x - it.position.x;
      const dz = p.z - it.position.z;
      const d = Math.hypot(dx, dz);
      if (d >= radius || d < 1e-6) continue;
      p.x = it.position.x + (dx / d) * radius;
      p.z = it.position.z + (dz / d) * radius;
    }
  }

  // Moves the sun and blends sky, fog, lights, water, haze, clouds, moon and stars for the time of day.
  applyTimeOfDay() {
    const sunDir = sunDirection(this.phase, this.sunDir);
    this.moonDir.copy(sunDir).negate();
    const look = sampleLook(sunDir.y, this.look, this.def.looks);
    const u = this.sky.material.uniforms;
    u.zenith.value.copy(look.zenith);
    u.horizon.value.copy(look.horizon);
    u.below.value.copy(look.below);
    u.sunColor.value.copy(look.sun);
    u.moonDir.value.copy(this.moonDir);
    u.moonLevel.value = look.moon;
    this.scene.fog.color.copy(look.horizon);
    this.scene.background.copy(look.horizon);
    this.hemi.color.copy(look.sky);
    this.hemi.groundColor.copy(look.ground);
    this.hemi.intensity = look.hemiI;
    this.sun.color.copy(look.light);
    // The light swaps from sun to moon at e = -0.03; fade it through zero there so shading doesn't jump.
    this.sun.intensity = look.lightI * Math.min(1, Math.abs(sunDir.y + 0.03) / 0.06);
    this.ocean.material.color.copy(look.water);
    this.ocean.material.emissive.copy(look.waterGlow);
    this.far.material.color.copy(look.hazeFar);
    this.near.material.color.copy(look.hazeNear);
    this.cloudMaterial.emissive.copy(look.cloud);
    this.cloudMaterial.emissiveIntensity = look.cloudI;
    // The blend pool's cloned materials carry the same tint through day and night.
    for (const mesh of this.cloudPool) {
      mesh.material.emissive.copy(look.cloud);
      mesh.material.emissiveIntensity = look.cloudI;
    }
    this.stars.material.opacity = look.stars;
    this.stars.visible = look.stars > 0.01;
    this.daylight = Math.max(0, Math.min(1, (sunDir.y + 0.1) / 0.35));
    if (this.coast) this.coast.light.value = this.daylight;
    if (this.rainbow) {
      // Fade out before sunset, when the sun is just above the horizon.
      this.rainbow.material.opacity = 0.55 * THREE.MathUtils.smoothstep(sunDir.y, 0.08, 0.25);
      this.rainbow.visible = this.rainbow.material.opacity > 0;
    }
    this.night.value = 1 - this.daylight;
  }

  update(dt, camera, focus) {
    this.time.value += dt;
    if (this.space) {
      // The backdrop follows the camera's translation only, so stars and far planets read as at infinity.
      this.space.backdrop.position.copy(camera.position);
      this.space.update(this.time.value);
      return;
    }
    this.phase = (this.phase + dt / this.dayLength) % 1;
    // The look changes slowly; ten updates a second are enough.
    this.lookAge = (this.lookAge ?? Infinity) + dt;
    if (this.lookAge >= 0.1) {
      this.lookAge = 0;
      this.applyTimeOfDay();
    }
    this.meteors.update(dt, camera, this.look.stars);
    const { x, z } = camera.position;
    this.sky.position.copy(camera.position);
    if (this.rainbow) this.rainbow.position.set(x, camera.position.y - 185, z - 2030);
    this.stars.position.copy(camera.position);
    this.far.position.set(x, 0, z);
    this.near.position.set(x, 0, z);
    this.ocean.position.set(Math.round(x / WATER_STEP) * WATER_STEP, 0, Math.round(z / WATER_STEP) * WATER_STEP);
    // Moonlight takes over once the sun is below the horizon.
    this.sun.position.copy(focus).addScaledVector(this.sunDir.y > -0.03 ? this.sunDir : this.moonDir, 200);
    this.sun.target.position.copy(focus);
    this.landmass?.update(focus.x, focus.z);
    this.land.update(focus.x, focus.z);
    this.land.tick(dt);
    this.coast?.update();
    this.clouds.update(focus.x, focus.z);
    this.drawProps(camera);
    this.updateNearClouds(camera);
  }

  // Submits only the props and clouds the camera can see; all of them stay placed for ground queries.
  drawProps(camera) {
    camera.updateMatrixWorld(); // the renderer has not run yet this frame
    this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.viewProjection, camera.coordinateSystem);
    this.land.draw(this.frustum);
    this.clouds.draw(this.frustum, camera.position);
  }

  // clone() does not copy onBeforeCompile or customProgramCacheKey, so this is a plain
  // Lambert: real blending, no depth writes, sorted per cluster by the renderer.
  addNearCloud() {
    const mesh = new THREE.Mesh(this.clouds.meshes[0].geometry, this.cloudMaterial.clone());
    mesh.material.transparent = true;
    mesh.material.depthWrite = false;
    mesh.visible = false;
    this.root.add(mesh);
    this.cloudPool.push(mesh);
    return mesh;
  }

  // Give each near cluster its own pooled mesh so the renderer can depth-sort it.
  updateNearClouds(camera) {
    let used = 0;
    for (const item of this.clouds.items) {
      const distanceSq = camera.position.distanceToSquared(item.position);
      if (distanceSq <= CLOUD_FADE_NEAR_SQ || distanceSq >= CLOUD_FADE_FAR_SQ) continue;
      const mesh = this.cloudPool[used] ?? this.addNearCloud();
      mesh.geometry = this.clouds.meshes[item.variant].geometry;
      mesh.position.copy(item.position);
      mesh.quaternion.setFromAxisAngle(UP, item.angle);
      mesh.scale.copy(item.scale);
      mesh.material.opacity = THREE.MathUtils.smoothstep(Math.sqrt(distanceSq), CLOUD_FADE_NEAR, CLOUD_FADE_FAR);
      mesh.visible = true;
      used++;
    }
    for (let i = used; i < this.cloudPool.length; i++) this.cloudPool[i].visible = false;
  }

  // Removes this world from the scene and frees its GPU resources.
  dispose() {
    this.scene.remove(this.root);
    this.coast?.dispose();
    const seen = new Set();
    this.root.traverse((o) => {
      for (const r of [o.geometry, ...[o.material].flat()]) {
        if (r && !seen.has(r)) { seen.add(r); r.dispose(); }
      }
    });
  }
}
