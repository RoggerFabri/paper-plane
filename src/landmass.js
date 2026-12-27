// Continuous terrain that follows the player: square rings of square cells, each ring twice as coarse as the one inside
// it, out to deep in the fog. Heights and colours come from the scene's ground functions.
//
// The hills must not seem to change while the rings follow the plane, so:
// - Vertices only ever stand on fixed world coordinates (multiples of their ring's cell), as the rings move by whole
//   cells of the outermost one. A vertex samples the same point of the ground for as long as it exists.
// - Towards the outside of a ring its extra vertices slide onto the coarser surface of the next one, by the plane's own
//   distance, in the vertex shader. By the time they are left out, or before they first show, they make no difference.
// When the player has moved a step, the next rings are prepared over a few frames in a second buffer, reusing the
// vertices already there, and swapped in when complete, so the TV never stalls on a rebuild.
import * as THREE from 'three';

// Cell size and outer edge (from the centre) of each ring. An edge is a whole number of cells of the next two rings.
const RINGS = [{ cell: 14, edge: 392 }, { cell: 28, edge: 896 }, { cell: 56, edge: 1344 }, { cell: 112, edge: 1680 }];
const FINEST = RINGS[0].cell;
const STEP = RINGS.at(-1).cell;
// How far the plane can be from the centre: half a step, and what it flies while the next rings are prepared.
const STRAY = STEP / 2 + 32;
const HEIGHTS_PER_FRAME = 900; // ground.height calls
const SLIDES_PER_FRAME = 4000; // vertices

// Everything about the rings that stays the same wherever they are.
function layout() {
  const x = [], z = [], slide = [], index = [];
  const grids = RINGS.map(({ cell, edge }, r) => {
    const m = edge / cell, side = 2 * m + 1, hole = r ? RINGS[r - 1].edge : 0;
    const ids = new Int32Array(side * side).fill(-1);
    // From the plane, in the larger of the distances along x and z: where the slide starts and where it is complete.
    const end = r < RINGS.length - 1 ? edge - STRAY : 2e9;
    const start = r < RINGS.length - 1 ? Math.max(end * 0.6, hole + STRAY) : 1e9;
    for (let j = 0; j < side; j++) {
      for (let i = 0; i < side; i++) {
        const ox = (i - m) * cell, oz = (j - m) * cell;
        if (Math.max(Math.abs(ox), Math.abs(oz)) < hole) continue;
        ids[j * side + i] = x.length;
        x.push(ox);
        z.push(oz);
        slide.push(start, end);
      }
    }
    return { cell, edge, m, side, ids };
  });
  const at = (r, ox, oz) => {
    const { cell, m, side, ids } = grids[r];
    const i = ox / cell + m, j = oz / cell + m;
    return Number.isInteger(i) && Number.isInteger(j) && i >= 0 && j >= 0 && i < side && j < side ? ids[j * side + i] : -1;
  };

  // The two vertices each one slides to the middle of (itself twice if the next ring has it too). In the middle of a
  // coarser cell that is its diagonal, which runs from (+x, -z) to (-x, +z) as in every cell.
  const slideTo = new Int32Array(x.length * 2);
  grids.forEach(({ cell, ids }, r) => {
    for (const v of ids) {
      if (v < 0) continue;
      const dx = r < grids.length - 1 && x[v] % (2 * cell) ? cell : 0, dz = r < grids.length - 1 && z[v] % (2 * cell) ? cell : 0;
      slideTo[v * 2] = at(r, x[v] + dx, z[v] - dz);
      slideTo[v * 2 + 1] = at(r, x[v] - dx, z[v] + dz);
    }
  });

  // Two triangles a cell. Along the hole, the finer ring has a vertex halfway up the cell's edge: the triangle there is
  // split at it, so the rings share all their vertices and no pixel can show through between them.
  grids.forEach(({ cell, m }, r) => {
    const hole = r ? RINGS[r - 1].edge : 0;
    const push = (a, b, c) => {
      const corners = [a, b, c];
      for (let k = 0; k < 3; k++) {
        const [p, q, o] = [corners[k], corners[(k + 1) % 3], corners[(k + 2) % 3]];
        const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
        const along = (p[0] === q[0] || p[1] === q[1]) && r && Math.max(Math.abs(mx), Math.abs(mz)) === hole
          && Math.max(Math.abs(p[0]), Math.abs(p[1])) === hole && Math.max(Math.abs(q[0]), Math.abs(q[1])) === hole;
        if (!along) continue;
        const middle = at(r - 1, mx, mz), [pv, qv, ov] = [p, q, o].map((c3) => at(r, ...c3));
        index.push(pv, middle, ov, middle, qv, ov);
        return;
      }
      index.push(...corners.map((c3) => at(r, ...c3)));
    };
    for (let j = -m; j < m; j++) {
      for (let i = -m; i < m; i++) {
        const w = i * cell, n = j * cell, e = w + cell, s = n + cell;
        if (Math.max(Math.abs(w + e), Math.abs(n + s)) / 2 < hole) continue;
        push([w, n], [w, s], [e, n]);
        push([e, n], [w, s], [e, s]);
      }
    }
  });
  return { x, z, slide, index, slideTo, at, count: x.length };
}

export class Landmass {
  // ground: { height(x, z), color(h, slope, x, z, outColor) }.
  constructor(parent, ground) {
    this.ground = ground;
    const { x, z, slide, index, count } = this.layout = layout();
    // heights and colours: a vertex's own, and what it slides to.
    this.buffers = [0, 1].map(() => ({
      heights: new Float32Array(count * 2),
      own: new Uint8Array(count * 4).fill(255),
      slid: new Uint8Array(count * 4).fill(255),
    }));
    const { heights, own, slid } = this.buffers[0];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(x.flatMap((ox, v) => [ox, 0, z[v]]), 3));
    geo.setAttribute('slide', new THREE.Float32BufferAttribute(slide, 2));
    geo.setAttribute('heights', new THREE.BufferAttribute(heights, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(own, 4, true));
    geo.setAttribute('slidColor', new THREE.BufferAttribute(slid, 4, true));
    geo.setIndex(index);
    this.focus = { value: new THREE.Vector2() }; // the plane, from the rings' centre
    this.mesh = new THREE.Mesh(geo, groundMaterial(this.focus));
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
    this.front = 0;
    this.centre = null;
    this.job = null; // { cx, cz, sampled, slid } while the next rings are being prepared
    this.color = new THREE.Color();
  }

  height(x, z) { return this.ground.height(x, z); }

  update(x, z) {
    const cx = Math.round(x / STEP) * STEP;
    const cz = Math.round(z / STEP) * STEP;
    const target = this.job ?? this.centre;
    if (!target || target.cx !== cx || target.cz !== cz) this.job = { cx, cz, sampled: 0, slid: 0 };
    // The first rings are prepared all at once.
    if (this.job) this.work(this.centre ? HEIGHTS_PER_FRAME : Infinity, this.centre ? SLIDES_PER_FRAME : Infinity);
    this.focus.value.set(x - this.centre.cx, z - this.centre.cz);
  }

  // Does part of the job: the vertices' own heights and colours, then what they slide to. Swaps the rings in at the end.
  work(heights, slides) {
    const { job, layout: { count } } = this;
    while (job.sampled < count && heights > 0) heights -= this.sample(job.sampled++);
    if (job.sampled < count) return;
    const end = Math.min(count, job.slid + slides);
    for (; job.slid < end; job.slid++) this.slide(job.slid);
    if (job.slid === count) this.swap();
  }

  // Own height and colour of vertex v; returns how many heights that took.
  sample(v) {
    const { ground, color, centre, job, layout: { x: ox, z: oz, at } } = this;
    const { heights, own } = this.buffers[1 - this.front];
    if (centre) {
      const x = ox[v] + job.cx - centre.cx, z = oz[v] + job.cz - centre.cz;
      for (let r = 0; r < RINGS.length; r++) {
        const u = at(r, x, z);
        if (u < 0) continue;
        const old = this.buffers[this.front];
        heights[v * 2] = old.heights[u * 2];
        for (let k = 0; k < 3; k++) own[v * 4 + k] = old.own[u * 4 + k];
        return 0;
      }
    }
    const x = job.cx + ox[v], z = job.cz + oz[v];
    const h = heights[v * 2] = ground.height(x, z);
    // The slope is always taken over the finest cell, so a colour does not depend on the ring.
    const slope = Math.hypot(h - ground.height(x - FINEST, z), h - ground.height(x, z - FINEST)) / FINEST;
    ground.color(h, slope, x, z, color);
    own[v * 4] = Math.round(color.r * 255);
    own[v * 4 + 1] = Math.round(color.g * 255);
    own[v * 4 + 2] = Math.round(color.b * 255);
    return 3;
  }

  slide(v) {
    const { slideTo } = this.layout;
    const { heights, own, slid } = this.buffers[1 - this.front];
    const p = slideTo[v * 2], q = slideTo[v * 2 + 1];
    heights[v * 2 + 1] = (heights[p * 2] + heights[q * 2]) / 2;
    for (let k = 0; k < 3; k++) slid[v * 4 + k] = (own[p * 4 + k] + own[q * 4 + k] + 1) >> 1;
  }

  swap() {
    const { cx, cz } = this.job;
    const { heights, own, slid } = this.buffers[1 - this.front];
    for (const [name, array] of Object.entries({ heights, color: own, slidColor: slid })) {
      const attribute = this.mesh.geometry.attributes[name];
      attribute.array = array;
      attribute.needsUpdate = true;
    }
    this.mesh.position.set(cx, 0, cz);
    this.front = 1 - this.front;
    this.centre = { cx, cz };
    this.job = null;
  }
}

function groundMaterial(focus) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFocus = focus;
    shader.vertexShader = `attribute vec2 slide, heights;\nattribute vec4 slidColor;\nuniform vec2 uFocus;\n${shader.vertexShader}`
      .replace('#include <color_vertex>', `#include <color_vertex>
        vec2 away = abs(position.xz - uFocus);
        float slid = smoothstep(slide.x, slide.y, max(away.x, away.y));
        vColor = mix(color, slidColor, slid);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.y = mix(heights.x, heights.y, slid);`);
  };
  material.customProgramCacheKey = () => 'landmass';
  return material;
}
