// A live frame as main.js assembles it: the world (contact shadows included) plus every actor it creates for the scene.
import * as THREE from 'three';
import { World } from '../src/world.js';
import { Birds } from '../src/birds.js';
import { Balloons } from '../src/balloons.js';
import { Boats } from '../src/boats.js';
import { Gulls } from '../src/gulls.js';
import { Rings } from '../src/rings.js';
import { createPlaneMesh, createTrails } from '../src/plane.js';
import { levelEffects } from '../src/quality.js';

export function liveFrame(def, level) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 2600);
  const world = new World(scene, def, def.space ? { dayLength: Infinity, phase: 0.75 } : { phase: 0.25 });
  const effects = levelEffects(level);
  const birds = def.creatures ? new Birds(scene, def.creatures) : null;
  const balloons = def.balloons ? new Balloons(scene) : null;
  const boats = def.boats ? new Boats(scene, (x, z) => world.groundHeight(x, z) > 0) : null;
  const gulls = boats ? new Gulls(scene, boats, world.land) : null;
  world.setQuality(effects);
  for (const crowd of [birds, balloons, gulls]) crowd?.setDensity(effects.density);
  const plane = createPlaneMesh(def.plane);
  // The blob shadow of main.js, shown on low flight.
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.7, 20),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.22, depthWrite: false }),
  );
  const trails = createTrails(scene, def.trail, def.trailColor);
  scene.add(plane, shadow);
  const rings = new Rings(scene, def.rings, (x, z) => world.groundHeight(x, z));

  return {
    scene,
    camera,
    // Sets the frame up with the plane at (x, z) flying along `heading` and the world's clock at `phase`.
    render(x, z, heading, phase) {
      if (!def.space) {
        world.phase = phase;
        world.applyTimeOfDay();
      }
      const flight = { x, y: 120, z, heading };
      plane.position.set(x, flight.y, z);
      plane.rotation.set(0, heading, 0, 'YXZ');
      camera.position.set(x + Math.sin(heading) * 17, flight.y + 5.5, z + Math.cos(heading) * 17);
      camera.lookAt(x - Math.sin(heading) * 12, flight.y + 1.5, z - Math.cos(heading) * 12);
      rings.reset(flight);
      rings.update(plane.position, 0, 0);
      trails.reset();
      trails.update(plane);
      world.update(0, camera, plane.position);
      for (const actor of [birds, balloons, boats, gulls]) actor?.update(0, plane.position);
    },
    dispose() {
      rings.clear();
      for (const actor of [birds, balloons, boats, gulls, trails]) actor?.dispose();
      world.dispose();
    },
  };
}
