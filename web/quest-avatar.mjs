import { Group } from 'three';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { avatarPlacement, prepareAvatarRig } from './avatar-placement.mjs';
import { applyArmPose } from './avatar-pose.mjs';
import { QuestMotion } from './quest-motion.mjs';

async function loadAvatar(connection, signal) {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  const gltf = await loader.parseAsync(
    await connection.request('/avatar', null, 60000, signal),
    '',
  );
  try {
    const { vrm, bones } = prepareAvatarRig(gltf);
    applyArmPose(bones);
    vrm.update(0);
    const { offset } = avatarPlacement(vrm);
    vrm.scene.position.add(offset);
    return { vrm, bones };
  } catch (error) {
    VRMUtils.deepDispose(gltf.scene);
    throw error;
  }
}

export class QuestAvatar {
  constructor(load = loadAvatar) {
    this.load = load;
    // Keep floor placement and orientation independent of the selected skeleton.
    this.root = new Group();
    this.root.position.y = 0.05;
    this.facing = 0;
    this.turn = 0;
    this.root.visible = false;
  }

  place(point, viewer) {
    const { position } = this.root;
    position.set(point.x, position.y, point.z);
    this.facing = Math.atan2(viewer.x - position.x, viewer.z - position.z);
    this.setTurn(this.turn);
    this.root.visible = true;
  }

  setTurn(angle) {
    this.turn = angle;
    this.root.rotation.y = this.facing + angle;
  }

  async refresh(connection, signal) {
    const selection = () => connection.request('/avatar/selection', null, 10000, signal);
    let { id } = await selection();
    while (id !== this.id) {
      const { vrm, bones } = await this.load(connection, signal);
      try {
        signal?.throwIfAborted();
        // Selection may have changed again while the VRM was downloaded and parsed.
        const current = await selection();
        signal?.throwIfAborted();
        if (current.id !== id) {
          id = current.id;
          continue;
        }
        if (this.motion) this.motion.bind(vrm, bones);
        else this.motion = new QuestMotion(vrm, bones);
        const previous = this.vrm;
        this.root.add(vrm.scene);
        this.vrm = vrm;
        this.id = id;
        if (previous) {
          previous.scene.removeFromParent();
          VRMUtils.deepDispose(previous.scene);
        }
      } finally {
        if (this.vrm !== vrm) VRMUtils.deepDispose(vrm.scene);
      }
    }
  }

  async synchronize(connection, signal) {
    await this.refresh(connection, signal);
    const settings = await connection.request('/animations', null, 15000, signal);
    signal?.throwIfAborted();
    this.motion.configure(settings, (id) =>
      connection.request('/animation/' + encodeURIComponent(id), null, 30000, signal),
    );
  }

  watch(connection, signal, notify) {
    let timer;
    const poll = async () => {
      if (signal.aborted) return;
      try {
        await this.synchronize(connection, signal);
        if (!signal.aborted) notify('');
      } catch (error) {
        if (!signal.aborted) {
          console.error('Avatar synchronization failed.', error);
          notify('Could not update the avatar. Retrying…');
        }
      }
      if (!signal.aborted) timer = setTimeout(poll, 5000);
    };
    signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    poll();
  }
}
