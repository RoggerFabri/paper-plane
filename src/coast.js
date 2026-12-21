// Signed distance to the nearest beach, sampled once on the existing wave surface.
// A whole number of texels per tile keeps the surf anchored when the grid scrolls.
import * as THREE from 'three';
import { rng } from './geometry.js';

// A small repeating tile of tapered glints. Mipmaps soften the distant ones.
// The existing swell carries them in and out of sight as each crest passes.
function rippleTexture() {
  const size = 128;
  const pixels = new Uint8Array(size * size);
  const rand = rng(731);
  for (let i = 0; i < 120; i++) {
    const x = Math.floor(rand() * size), y = Math.floor(rand() * size);
    const length = 2 + Math.floor(rand() * 6);
    const brightness = 90 + rand() * 165;
    for (let dx = -length; dx <= length; dx++) {
      const k = y * size + (x + dx + size) % size;
      pixels[k] = Math.max(pixels[k], brightness * (1 - Math.abs(dx) / (length + 1)));
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RedFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = texture.needsUpdate = true;
  return texture;
}

const TILE_PIXELS = 100;
const INNER = 8, OUTER = 40;
const CLOUD_GLSL = `
  float cloudShadow(vec2 p) {
    float n = sin(p.x * 0.0125) + sin(p.y * 0.0107)
      + sin((p.x + p.y) * 0.0071) + sin((p.x - p.y) * 0.0163);
    return smoothstep(0.8, 2.8, n) * 0.32;
  }`;

// Only shade shallows and foam in the narrow coastal band.
const SURF_GLSL = `
  float glint = texture2D(uRipples, vRipples.xy).r;
  float crest = vRipples.z;
  diffuseColor.rgb *= 0.78 + 0.43 * crest;
  diffuseColor.rgb += vec3(0.54, 0.83, 0.88) * glint * (0.09 + 0.78 * crest * crest);
  vec2 uvCoast = (vCoast - uOrigin) / uExtent;
  float d = texture2D(uCoast, uvCoast).r * ${(INNER + OUTER).toFixed(1)} - ${INNER.toFixed(1)};
  if (d < 36.0) {
    vec2 edge = min(uvCoast, 1.0 - uvCoast);
    float fade = smoothstep(0.0, 0.03, min(edge.x, edge.y));
    float shallow = 1.0 - smoothstep(2.0, 36.0, d);
    vec3 water = mix(diffuseColor.rgb, vec3(0.055, 0.78, 0.61), shallow * 0.82);
    float surge = sin(uTime * 1.25 + (vCoast.x - vCoast.y) * 0.044);
    float chop = sin(vCoast.x * 0.32 + uTime) + sin(vCoast.y * 0.29 - uTime);
    // The two wave systems beat together into broad strong and weak stretches,
    // so the shore reads as an intermittent moving line, not a full white rim.
    float wash = smoothstep(-0.7, 1.2, chop + surge * 1.6);
    float foam = 1.0 - smoothstep(0.3, 1.7, abs(d - 2.3 - surge * 1.8 + chop * 0.7));
    water = mix(water, vec3(0.94, 0.99, 1.0), foam * (0.25 + 0.55 * wash));
    diffuseColor.rgb = mix(diffuseColor.rgb, water, fade);
  }`;

export class Coast {
  constructor(land, profiles) {
    this.land = land;
    this.profiles = profiles;
    this.light = { value: 1 };
    this.ripples = rippleTexture();
    this.origin = new THREE.Vector2();
    const tiles = 2 * land.radius + 1;
    const n = tiles * TILE_PIXELS;
    this.extent = tiles * land.tileSize;
    this.texture = new THREE.DataTexture(new Uint8Array(n * n), n, n, THREE.RedFormat);
    this.texture.magFilter = this.texture.minFilter = THREE.LinearFilter;
  }

  update() {
    const { items, centre, tileSize, radius } = this.land;
    if (this.centre === centre) return;
    this.centre = centre;
    const { data, width: n } = this.texture.image;
    data.fill(255);
    const ox = (centre[0] - radius) * tileSize, oz = (centre[1] - radius) * tileSize;
    this.origin.set(ox, oz);
    const step = tileSize / TILE_PIXELS;
    for (const { variant, position, scale, angle } of items) {
      const profile = this.profiles[variant];
      const { radii, min, max } = profile;
      const ca = Math.cos(angle), sa = Math.sin(angle);
      const avg = (scale.x + scale.z) / 2;
      const reach = max * Math.max(scale.x, scale.z) + OUTER;
      const inner2 = (min * Math.min(scale.x, scale.z) - INNER) ** 2;
      const x0 = Math.max(0, Math.floor((position.x - reach - ox) / step));
      const x1 = Math.min(n, Math.ceil((position.x + reach - ox) / step));
      const z0 = Math.max(0, Math.floor((position.z - reach - oz) / step));
      const z1 = Math.min(n, Math.ceil((position.z + reach - oz) / step));
      for (let j = z0; j < z1; j++) {
        const dz = oz + (j + 0.5) * step - position.z;
        for (let i = x0; i < x1; i++) {
          const dx = ox + (i + 0.5) * step - position.x;
          const worldR2 = dx * dx + dz * dz;
          if (worldR2 < inner2 || worldR2 > reach * reach) continue;
          // Inverse instance rotation, then undo the island's non-uniform scale.
          const x = (ca * dx - sa * dz) / scale.x, z = (sa * dx + ca * dz) / scale.z;
          const t = (Math.atan2(z, x) / (2 * Math.PI) + 1) * radii.length;
          const k = Math.floor(t);
          const a = radii[k % radii.length], b = radii[(k + 1) % radii.length];
          const distance = (Math.sqrt(x * x + z * z) - (a + (b - a) * (t - k))) * avg;
          const index = j * n + i;
          data[index] = Math.min(data[index], Math.max(0, (distance + INNER) * (255 / (INNER + OUTER))));
        }
      }
    }
    this.texture.needsUpdate = true;
  }

  // Use the same moving world-space projection over land and sea. The existing
  // vertex hooks already bind uTime. Shade diffuse light, not windows or fog.
  shade(shader, ocean) {
    shader.uniforms.uDaylight = this.light;
    const varying = `varying float vShadow;\n${ocean ? 'varying vec2 vCoast; varying vec3 vRipples;' : ''}\n`;
    shader.vertexShader = `${varying}uniform float uDaylight;\n${CLOUD_GLSL}\n${shader.vertexShader}`.replace(
      '#include <project_vertex>', `#include <project_vertex>
      vec2 groundXZ = (modelMatrix * ${ocean ? '' : 'instanceMatrix * '}vec4(transformed, 1.0)).xz;
      ${ocean ? `vCoast = groundXZ;
      vec2 drift = vec2(2.5, 3.8) * uTime;
      vRipples.xy = (groundXZ + drift + vec2(0.0, transformed.y * 1.6)) / 192.0;
      vRipples.z = smoothstep(-1.6, 1.6, transformed.y);` : ''}
      vShadow = cloudShadow(groundXZ + vec2(-8.0, 4.0) * uTime) * uDaylight;`);
    if (ocean) {
      shader.uniforms.uCoast = { value: this.texture };
      shader.uniforms.uRipples = { value: this.ripples };
      shader.uniforms.uOrigin = { value: this.origin };
      shader.uniforms.uExtent = { value: this.extent };
      shader.fragmentShader = `uniform sampler2D uCoast, uRipples; uniform vec2 uOrigin; uniform float uExtent, uTime;\n${shader.fragmentShader}`;
    }
    shader.fragmentShader = varying + shader.fragmentShader.replace('#include <color_fragment>',
      `#include <color_fragment>\n${ocean ? SURF_GLSL : ''}\n diffuseColor.rgb *= 1.0 - vShadow;`);
  }

  dispose() {
    this.texture.dispose();
    this.ripples.dispose();
  }
}
