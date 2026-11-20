import { Box3, Vector3, Mesh, PlaneGeometry, ShadowMaterial, PCFShadowMap } from 'three';

export class AvatarShadows {
  constructor(scene, renderer, quality = {}) {
    this.quality = quality;
    this.renderer = renderer;
    renderer.shadowMap.type = PCFShadowMap;
    this.floor = new Mesh(
      new PlaneGeometry(1, 1),
      new ShadowMaterial({ opacity: 0.24, depthWrite: false }),
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.floor.visible = false;
    scene.add(this.floor);
    this.model = null;
    this.enabled = false;
    this.shadeStrength = 0;
    this.originalShades = new Map();
  }
  setModel(model) {
    this.restoreShades();
    this.originalShades.clear();
    this.model = model;
    if (!model) {
      this.bounds = null;
      this.floor.visible = false;
      return;
    }
    model.traverse((object) => {
      if (!object.isMesh) return;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (material.isMToonMaterial && !material.isOutline && !this.originalShades.has(material))
          this.originalShades.set(material, material.shadeColorFactor.clone());
      }
    });
    this.bounds = new Box3().setFromObject(model);
    this.updateMeshes();
    this.updateShades();
  }
  restoreShades() {
    for (const [material, color] of this.originalShades) material.shadeColorFactor.copy(color);
  }
  updateShades() {
    // Always derive from the original color so repeated toggles cannot accumulate darkening.
    for (const [material, color] of this.originalShades)
      material.shadeColorFactor
        .copy(color)
        .multiplyScalar(this.enabled ? 1 - this.shadeStrength : 1);
  }
  updateMeshes() {
    this.model?.traverse((object) => {
      if (!object.isMesh) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      // Blended hair and accessories without a cutout would cast solid silhouettes.
      object.castShadow =
        this.enabled &&
        materials.some((material) => !material.isMToonMaterial || !material.isOutline) &&
        materials.some((material) => !material.transparent || material.alphaTest > 0);
      object.receiveShadow = this.enabled;
    });
  }
  setStrength(value) {
    this.shadeStrength = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
    this.updateShades();
    // Keep the established appearance at the distribution's original contrast of 0.55.
    this.floor.material.opacity = (0.24 * this.shadeStrength) / 0.55;
    if (this.key) this.key.shadow.intensity = Math.min(1, this.shadeStrength / 0.55);
  }
  apply(lighting, enabled, shadeStrength = 0, side = 'right') {
    this.side = side;
    this.key = null;
    this.shadeStrength = Number.isFinite(shadeStrength)
      ? Math.max(0, Math.min(1, shadeStrength))
      : 0;
    this.enabled = enabled;
    this.renderer.shadowMap.enabled = enabled;
    this.renderer.shadowMap.needsUpdate = true;
    this.updateMeshes();
    this.updateShades();
    const key = lighting.group.children.find((light) => light.isDirectionalLight);
    this.floor.visible = !!(enabled && key && this.bounds);
    if (!this.floor.visible) return;
    const center = this.bounds.getCenter(new Vector3());
    const size = this.bounds.getSize(new Vector3());
    const extent = Math.max(size.x, size.y, size.z, 0.01);
    this.key = key;
    this.center = center;
    this.extent = extent;
    this.lightOffset = key.position.clone();
    // Preserve the light direction while centering the shadow camera on the avatar.
    key.position
      .normalize()
      .multiplyScalar(extent * 3)
      .add(center);
    key.target.position.copy(center);
    lighting.group.add(key.target);
    key.castShadow = true;
    const mapSize = Math.min(
      this.quality.mapSize ?? 2048,
      this.renderer.capabilities?.maxTextureSize ?? 2048,
    );
    key.shadow.mapSize.set(mapSize, mapSize);
    key.shadow.radius = this.quality.filterRadius ?? 1;
    const camera = key.shadow.camera;
    camera.left = camera.bottom = -extent;
    camera.right = camera.top = extent;
    camera.near = extent * 0.1;
    camera.far = extent * 6;
    camera.updateProjectionMatrix();
    this.fitShadowCamera();
    this.floor.position.set(center.x, this.bounds.min.y - extent * 0.001, center.z);
    this.floor.scale.setScalar(extent * 6);
    this.setStrength(shadeStrength);
  }
  fitShadowCamera() {
    const key = this.key,
      camera = key.shadow.camera;
    key.parent?.updateMatrixWorld(true);
    key.shadow.updateMatrices(key);
    // Fit in light space: all body parts can still cast onto the face or floor.
    const projected = new Box3(),
      point = new Vector3();
    for (const x of [this.bounds.min.x, this.bounds.max.x])
      for (const y of [this.bounds.min.y, this.bounds.max.y])
        for (const z of [this.bounds.min.z, this.bounds.max.z])
          projected.expandByPoint(point.set(x, y, z).applyMatrix4(camera.matrixWorldInverse));
    const size = projected.getSize(new Vector3());
    const padding = this.extent * (this.quality.boundsPadding ?? 0.1);
    const width = Math.max(size.x + padding * 2, this.extent * 0.01);
    const height = Math.max(size.y + padding * 2, this.extent * 0.01);
    const texelX = width / key.shadow.mapSize.x,
      texelY = height / key.shadow.mapSize.y;
    // Quantize the center to avoid sub-texel drift while orbiting.
    const centerX = Math.round((projected.min.x + projected.max.x) / 2 / texelX) * texelX;
    const centerY = Math.round((projected.min.y + projected.max.y) / 2 / texelY) * texelY;
    camera.left = centerX - width / 2;
    camera.right = centerX + width / 2;
    camera.bottom = centerY - height / 2;
    camera.top = centerY + height / 2;
    camera.updateProjectionMatrix();
    key.shadow.bias = -0.00002;
    key.shadow.normalBias = Math.max(texelX, texelY) * 0.75;
  }
  updateDirection(camera) {
    if (!this.enabled || !this.key) return;
    // Screen-left/right follows the view when the user orbits around the avatar.
    camera.updateMatrixWorld();
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    right.y = 0;
    right.normalize();
    const front = new Vector3().crossVectors(right, new Vector3(0, 1, 0));
    const offset = right
      .multiplyScalar(Math.abs(this.lightOffset.x) * (this.side === 'left' ? -1 : 1))
      .addScaledVector(front, Math.abs(this.lightOffset.z));
    offset.y = this.lightOffset.y;
    offset
      .normalize()
      .multiplyScalar(this.extent * 3)
      .add(this.center);
    if (this.key.position.distanceToSquared(offset) > 1e-12) {
      this.key.position.copy(offset);
      this.fitShadowCamera();
    }
  }
  dispose() {
    this.restoreShades();
    this.originalShades.clear();
    this.floor.removeFromParent();
    this.floor.geometry.dispose();
    this.floor.material.dispose();
  }
}
