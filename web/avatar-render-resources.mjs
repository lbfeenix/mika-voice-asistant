// Keep the model and audio intact; Three.js recreates these buffers on the next render.
export function releaseAvatarRenderBuffers(renderer, scene) {
  renderer.setSize(1, 1, false);
  renderer.renderLists.dispose();
  scene.traverse((object) => {
    if (!object.shadow) return;
    object.shadow.dispose();
    object.shadow.map = null;
    object.shadow.mapPass = null;
    object.shadow.needsUpdate = true;
  });
  renderer.shadowMap.needsUpdate = true;
}
