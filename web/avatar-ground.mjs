import {
  CylinderGeometry,
  PlaneGeometry,
  Mesh,
  MeshStandardMaterial,
  DataTexture,
  RGBAFormat,
  LinearFilter,
  Group,
  Box3,
  Vector3,
  Raycaster,
} from 'three';

export function disposeGroundModel(model) {
  const resources = new Set();
  model.traverse((object) => {
    if (object.geometry) resources.add(object.geometry);
    if (object.skeleton) resources.add(object.skeleton);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!material) continue;
      resources.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
    }
  });
  model.removeFromParent();
  for (const resource of resources) {
    resource.dispose();
    if (resource.isTexture) resource.source?.data?.close?.();
  }
}

export class AvatarGround {
  constructor(scene, appearance) {
    this.scene = scene;
    this.appearance = appearance;
    this.mode = 'none';
    this.custom = null;
    this.transform = { scale: 1, rotation: 0, offset: 0 };
    const size = 128;
    const pixels = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const radius = Math.hypot((2 * x) / (size - 1) - 1, (2 * y) / (size - 1) - 1);
        const fade = Math.max(0, Math.min(1, (1 - radius) / 0.25));
        const value = Math.round(255 * fade * fade * (3 - 2 * fade));
        pixels.set([value, value, value, 255], (y * size + x) * 4);
      }
    }
    this.fade = new DataTexture(pixels, size, size, RGBAFormat);
    this.fade.magFilter = this.fade.minFilter = LinearFilter;
    this.fade.needsUpdate = true;
    const material = new MeshStandardMaterial({ color: appearance.color, roughness: 0.9 });
    this.pedestal = new Mesh(new CylinderGeometry(1, 1, 1, 96), material);
    this.floor = new Mesh(
      new PlaneGeometry(2, 2),
      new MeshStandardMaterial({
        color: appearance.color,
        roughness: 0.9,
        transparent: true,
        alphaMap: this.fade,
        depthWrite: false,
      }),
    );
    this.floor.rotation.x = -Math.PI / 2;
    for (const mesh of [this.pedestal, this.floor]) {
      mesh.receiveShadow = true;
      mesh.visible = false;
      scene.add(mesh);
    }
  }

  setHeight(height) {
    this.height = height;
    const { pedestalRadius, pedestalHeight, floorRadius } = this.appearance;
    const thickness = height * pedestalHeight;
    this.pedestal.scale.set(height * pedestalRadius, thickness, height * pedestalRadius);
    // The avatar's measured soles stay at zero; the support extends downwards.
    this.pedestal.position.y = -thickness / 2 - height * 0.0001;
    this.floor.scale.setScalar(height * floorRadius);
    this.floor.position.y = -height * 0.0001;
    this.updateCustom();
    this.setMode(this.mode);
  }

  setColor(color) {
    this.pedestal.material.color.set(color);
    this.floor.material.color.set(color);
  }

  setCustomModel(model) {
    const support = new Group();
    support.add(model);
    support.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(support, true);
    const size = bounds.getSize(new Vector3());
    const diameter = Math.max(size.x, size.z);
    if (!Number.isFinite(diameter) || !Number.isFinite(size.y) || diameter <= 0 || bounds.isEmpty())
      throw new Error('The pedestal model has no usable geometry.');
    const ray = new Raycaster(
      new Vector3(0, bounds.max.y + Math.max(size.y, 1), 0),
      new Vector3(0, -1, 0),
    );
    const hit = ray.intersectObject(support, true)[0];
    if (!hit || !Number.isFinite(hit.point.y))
      throw new Error('The pedestal has no surface at its center (X=0, Z=0).');
    support.userData.groundDiameter = diameter;
    support.userData.groundSurface = hit.point.y;
    support.traverse((object) => {
      if (object.isMesh) object.receiveShadow = true;
    });
    this.clearCustom();
    this.custom = support;
    this.scene.add(support);
    this.updateCustom();
    this.setMode(this.mode);
  }

  clearCustom() {
    if (this.custom) disposeGroundModel(this.custom);
    this.custom = null;
  }

  setTransform(scale, rotation, offset) {
    this.transform = { scale, rotation, offset };
    this.updateCustom();
  }

  updateCustom() {
    if (!this.custom || !this.height) return;
    const { scale, rotation, offset } = this.transform;
    const factor =
      (this.height * this.appearance.pedestalRadius * 2 * scale) /
      this.custom.userData.groundDiameter;
    this.custom.scale.setScalar(factor);
    this.custom.rotation.y = (rotation * Math.PI) / 180;
    this.custom.position.y =
      -this.custom.userData.groundSurface * factor + this.height * (offset - 0.0001);
    this.custom.updateMatrixWorld(true);
  }

  setMode(mode) {
    this.mode = mode;
    this.pedestal.visible = !!this.height && mode === 'pedestal';
    this.floor.visible = !!this.height && mode === 'floor';
    if (this.custom) this.custom.visible = !!this.height && mode === 'custom';
  }

  dispose() {
    this.clearCustom();
    for (const mesh of [this.pedestal, this.floor]) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.fade.dispose();
  }
}
