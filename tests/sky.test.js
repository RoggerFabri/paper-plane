import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WebGLRenderList } from 'three/src/renderers/webgl/WebGLRenderLists.js';
import { SCENES } from '../src/scenes.js';
import { liveFrame } from './live-frame.js';

// Everything a live frame draws, sorted as the renderer sorts it.
function drawOrder({ scene, camera }) {
  const list = new WebGLRenderList();
  const at = new THREE.Vector3();
  list.init();
  scene.traverseVisible((object) => {
    if (!object.material) return;
    const z = at.setFromMatrixPosition(object.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z;
    list.push(object, object.geometry, object.material, 0, -z, null, camera);
  });
  list.sort();
  return { opaque: list.opaque.map((item) => item.object), transparent: list.transparent.map((item) => item.object) };
}

for (const id of ['islands', 'candy']) {
  test(`${id}: the sky is the last opaque draw, behind everything, and blending is unaffected`, () => {
    const frame = liveFrame(SCENES[id], 'high');
    try {
      // Night, so the stars are drawn too.
      frame.render(0, 0, 0, id === 'candy' ? 0.25 : 0.75);
      frame.scene.updateMatrixWorld(true);
      const { opaque, transparent } = drawOrder(frame);
      const sky = opaque.at(-1);
      assert.equal(sky.material.side, THREE.BackSide);
      assert.ok(sky.material.uniforms.zenith, 'the last opaque draw is not the sky');
      // Depth-tested on the far plane without writing depth: it fills only what nothing else covered.
      assert.equal(sky.material.depthTest, true);
      assert.equal(sky.material.depthWrite, false);
      assert.equal(sky.material.depthFunc, THREE.LessEqualDepth);
      assert.match(sky.material.vertexShader, /gl_Position = .*\.xyww;/);
      // Anything drawn before it that left no depth behind would now be painted over.
      for (const object of opaque.slice(0, -1)) {
        assert.ok(object.material.depthWrite && object.material.depthTest, `${object.type} would vanish under the sky`);
      }
      // The blended meshes are a later pass, so they still compose over the sky; the rainbow stays behind them.
      if (SCENES[id].rainbow) assert.ok(transparent[0].geometry.type === 'RingGeometry', 'rainbow is not the first blended draw');
      assert.ok(transparent.every((object) => object.renderOrder >= -1));
    } finally {
      frame.dispose();
    }
  });
}
