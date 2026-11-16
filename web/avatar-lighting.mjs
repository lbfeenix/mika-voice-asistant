import { Group, HemisphereLight, DirectionalLight } from 'three';

export class AvatarLighting {
  constructor(scene) {
    this.group = new Group();
    scene.add(this.group);
    this.brightness = 1;
  }
  setBrightness(value) {
    this.brightness = value;
    for (const light of this.group.children)
      if (light.isLight) light.intensity = light.userData.baseIntensity * value;
  }
  apply(profiles, id, brightness = 1) {
    for (const light of [...this.group.children]) {
      this.group.remove(light);
      light.dispose?.();
    }
    const profile = profiles.find((profile) => profile.id === id);
    for (const entry of profile?.lights ?? []) {
      const light =
        entry.type === 'hemisphere'
          ? new HemisphereLight(entry.color, entry.groundColor, entry.intensity)
          : new DirectionalLight(entry.color, entry.intensity);
      if (entry.position) light.position.fromArray(entry.position);
      light.userData.baseIntensity = entry.intensity;
      this.group.add(light);
    }
    this.setBrightness(brightness);
  }
}
