// Contact shadows: a soft dark disc on the ground under a prop, so it does not read as floating.
import * as THREE from 'three';

const SEGMENTS = 8; // triangles per disc
// The gradient ends inside the octagon's edges, so its corners never show.
const EDGE = Math.cos(Math.PI / SEGMENTS);
const CORE = 0.4; // share of the radius that is fully dark
const OPACITY = 0.48;
// World units a disc is raised off the ground along its normal: the terrain mesh runs straight between samples.
export const BLOB_LIFT = 0.5;
const UP = new THREE.Vector3(0, 1, 0);

// How dark a disc is `d` radii from its centre, 1 to 0.
export function blobAlpha(d) {
  const t = Math.max(0, Math.min(1, (d - CORE) / (EDGE - CORE)));
  return 1 - t * t * (3 - 2 * t);
}

function blobTexture(size = 32) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      data[(y * size + x) * 4 + 3] = Math.round(255 * blobAlpha(Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5) * 2));
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// The disc's geometry (radius 1, facing up) and material; disposing the material frees its texture too.
export function blobShape() {
  const geometry = new THREE.CircleGeometry(1, SEGMENTS).rotateX(-Math.PI / 2);
  const map = blobTexture();
  // Black over black gives the same result in any order, so the instances need no sorting.
  const material = new THREE.MeshBasicMaterial({
    color: 0x000000, map, transparent: true, opacity: OPACITY, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
  });
  material.addEventListener('dispose', () => map.dispose());
  return { geometry, material };
}

// Where a disc of `radius` lies under something standing at (x, z) on the ground height(x, z): tilted to the slope
// across its own width and lifted along that normal.
export function blobPose(x, z, radius, height) {
  const west = height(x - radius, z), east = height(x + radius, z);
  const north = height(x, z - radius), south = height(x, z + radius);
  const normal = new THREE.Vector3(west - east, 2 * radius, north - south).normalize();
  // In a hollow a disc at the centre's height would sink into the sides, so it rides at the height of its rim.
  const y = Math.max(height(x, z), (west + east + north + south) / 4);
  return {
    position: new THREE.Vector3(x, y, z).addScaledVector(normal, BLOB_LIFT),
    rotation: new THREE.Quaternion().setFromUnitVectors(UP, normal),
    scale: new THREE.Vector3(radius, radius, radius),
  };
}
