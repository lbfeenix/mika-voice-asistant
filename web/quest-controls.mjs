import { AvatarPicker } from './avatar-picking.mjs';
import { joint, QuestBody, trackedHand } from './quest-touch.mjs';
import { Vector3, Quaternion, Ray } from 'three';

const range = 6;
const turnDeadZone = 0.012;
const quarterTurnDistance = 0.2;
export const rimTolerance = 0.03;
export const handleRadius = 0.26;
const revealRadius = handleRadius * 1.5;

export class QuestControls {
  constructor(avatar, voice, interact, status, picker = new AvatarPicker()) {
    this.avatar = avatar;
    this.voice = voice;
    this.interact = interact;
    this.status = status;
    this.picker = picker;
    this.picker.raycaster.far = range;
    this.viewer = new Vector3();
    this.ray = new Ray();
    this.rotation = new Quaternion();
    this.floor = new Vector3();
    this.active = null;
    this.body = new QuestBody();
    this.previewPoint = new Vector3();
    this.samples = new Map();
  }

  // WebXR supplies the same selection events for a pinch and a controller trigger.
  point(frame, space, source) {
    if (!space || !source) return false;
    const pose = frame.getPose(source.targetRaySpace, space);
    if (!pose) return false;
    this.ray.origin.copy(pose.transform.position);
    this.rotation.copy(pose.transform.orientation);
    this.ray.direction.set(0, 0, -1).applyQuaternion(this.rotation);
    return true;
  }

  direct(frame, space, source) {
    if (!source.hand || !this.avatar.root.visible) return false;
    const hand = trackedHand(frame, source.hand, space);
    // An occluded hand cannot safely select a remote target.
    this.body.update(this.avatar.vrm);
    return !hand || this.body.near(hand);
  }

  floorPoint() {
    const { origin, direction } = this.ray;
    if (direction.y >= -0.05) return null;
    const distance = -origin.y / direction.y;
    if (distance < 0 || distance > range) return null;
    this.ray.at(distance, this.floor);
    this.floor.y = 0.01;
    return this.floor;
  }

  floorDistance(floor) {
    const { x, z } = this.avatar.root.position;
    return Math.hypot(floor.x - x, floor.z - z);
  }

  floorAction(floor, hit) {
    // At the feet the disk and rim take priority. A torso hit can project onto the floor behind it.
    if (!floor || (hit && hit.y >= this.avatar.root.position.y + 0.15)) return null;
    const radius = this.floorDistance(floor);
    if (radius < handleRadius - rimTolerance) return 'move';
    if (radius <= handleRadius + rimTolerance) return 'ring';
    return null;
  }

  previewTarget(floor, handle) {
    const point = this.body.preview(this.ray, range, this.previewPoint);
    handle.visible = point
      ? this.body.previewLeg
      : !!floor && this.floorDistance(floor) <= revealRadius;
    return this.floorAction(floor, point) ? floor : point;
  }

  grip(frame, space, source) {
    if (source.hand) return joint(frame, source.hand, space, 'wrist');
    const pose = frame.getPose(source.gripSpace || source.targetRaySpace, space);
    return pose && new Vector3().copy(pose.transform.position);
  }

  begin(frame, space, source, now) {
    if (this.active || !space || this.direct(frame, space, source)) return;
    const { root } = this.avatar;
    if (source.handedness === 'left') {
      if (root.visible && this.voice.connection.audio.microphone) {
        this.voice.start();
        if (this.voice.recording) this.active = { source, kind: 'speech' };
      }
      return;
    }
    if (source.handedness !== 'right' || !this.point(frame, space, source)) return;
    const floor = this.floorPoint();
    if (!root.visible) {
      if (!floor) return this.status('Point down at the floor.');
      this.avatar.place(floor, this.viewer);
      this.status('');
      return;
    }

    // Only the start of a selection needs the animated mesh and its anatomical label.
    const hit = this.picker.pickRay(this.ray.origin, this.ray.direction, this.avatar.vrm);
    const kind = this.floorAction(floor, hit.point);
    if (kind === 'move') {
      this.active = {
        source,
        kind,
        anchor: root.position.clone(),
        grab: floor.clone(),
        valid: true,
      };
    } else if (kind === 'ring') {
      const start = this.grip(frame, space, source);
      if (!start) return;
      // Freeze the viewer's lateral axis at grab time, independent of Mika's own turn.
      const right = new Vector3(
        this.viewer.z - root.position.z,
        0,
        root.position.x - this.viewer.x,
      );
      if (right.lengthSq() < 0.0001) right.set(1, 0, 0);
      this.active = { source, kind, start, right: right.normalize(), turn: this.avatar.turn };
    } else if (hit.part !== 'outside') {
      if (source.hand)
        this.active = { source, kind: 'click', part: hit.part, now, point: hit.point };
      else this.interact(hit.part);
    }
  }

  end(source, now, cancel = false) {
    const action = this.active;
    if (!action || action.source !== source) return;
    this.active = null;
    if (action.kind === 'speech') this.voice.stop(cancel);
    if (action.kind === 'ring' && cancel) this.avatar.setTurn(action.turn);
    if (action.kind === 'move' && (cancel || !action.valid))
      this.avatar.root.position.copy(action.anchor);
    if (!cancel && action.kind === 'click' && now - action.now <= 550) this.interact(action.part);
  }

  cancel() {
    if (this.active) this.end(this.active.source, 0, true);
  }

  showBeam(markers, target) {
    const { beam } = markers;
    beam.visible = true;
    beam.position.copy(this.ray.origin);
    beam.quaternion.copy(this.rotation);
    beam.scale.z = this.ray.origin.distanceTo(target) / range;
  }

  update(frame, space, sources, markers) {
    this.samples.clear();
    const { root } = this.avatar;
    const action = this.active;
    for (const mesh of Object.values(markers)) mesh.visible = false;
    if (action && !Array.from(sources).includes(action.source)) return this.cancel();
    let grip;
    if (action?.source.hand || action?.kind === 'ring') {
      grip = this.grip(frame, space, action.source);
      if (!grip) return this.cancel();
    }
    if (root.visible) markers.handle.position.set(root.position.x, 0.012, root.position.z);
    if (action?.kind === 'speech') return;
    if (action && action.kind !== 'move' && this.point(frame, space, action.source)) {
      this.body.update(this.avatar.vrm);
      this.previewTarget(this.floorPoint(), markers.handle);
    }
    if (action?.kind === 'ring') {
      const sideways = grip.dot(action.right) - action.start.dot(action.right);
      // Ignore the first 12 mm of lateral jitter. A 20 cm sweep turns Mika by a quarter turn.
      const travel = Math.sign(sideways) * Math.max(0, Math.abs(sideways) - turnDeadZone);
      const quarterTurns = travel / (quarterTurnDistance - turnDeadZone);
      this.avatar.setTurn(action.turn + quarterTurns * (Math.PI / 2));
      markers.dot.position.copy(markers.handle.position);
      markers.dot.position.x += Math.sin(root.rotation.y) * handleRadius;
      markers.dot.position.z += Math.cos(root.rotation.y) * handleRadius;
      markers.dot.visible = true;
      return;
    }
    if (action?.kind === 'click') {
      markers.dot.position.copy(action.point);
      markers.dot.visible = true;
      return;
    }
    if (action?.kind === 'move') {
      if (!this.point(frame, space, action.source)) return this.cancel();
      const floor = this.floorPoint();
      action.valid = !!floor;
      if (!floor) return;
      root.position.x = action.anchor.x + floor.x - action.grab.x;
      root.position.z = action.anchor.z + floor.z - action.grab.z;
      markers.handle.position.set(root.position.x, 0.012, root.position.z);
      markers.handle.visible = true;
      markers.dot.position.copy(floor);
      markers.dot.visible = true;
      this.showBeam(markers, floor);
      return;
    }

    for (const source of sources) {
      if (source.handedness !== 'right') continue;
      if (root.visible) {
        this.body.update(this.avatar.vrm);
        if (source.hand) {
          const hand = trackedHand(frame, source.hand, space);
          this.samples.set(source, hand);
          if (!hand || this.body.near(hand)) continue;
        }
      }
      if (!this.point(frame, space, source)) continue;
      const floor = this.floorPoint();
      if (!root.visible) {
        if (!floor) continue;
        markers.placement.position.copy(floor);
        markers.placement.visible = true;
        this.showBeam(markers, floor);
        return;
      }
      const target = this.previewTarget(floor, markers.handle);
      if (!target) continue;
      markers.dot.position.copy(target);
      markers.dot.visible = true;
      this.showBeam(markers, target);
      return;
    }
  }
}
