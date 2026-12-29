import { Raycaster, Vector2, Vector3, Triangle, Quaternion } from 'three';
const LABELS = {
  head: 'head',
  hair: 'hair',
  face: 'face',
  torso: 'torso',
  chest: 'chest',
  abdomen: 'abdomen',
  buttocks: 'buttocks',
  back: 'back',
  tail: 'tail',
  leftArm: 'left arm',
  rightArm: 'right arm',
  leftLeg: 'left leg',
  rightLeg: 'right leg',
};
function tailName(name) {
  const raw = (name || '').toLowerCase();
  // Hair styles and clothing tails are not anatomical tails.
  if (/hair|pony.?tail|pig.?tail|twin.?tail|coat.?tail|tail.?coat/u.test(raw)) return false;
  const text = (name || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return /(?:^|[^a-z])tail(?:[0-9_ .-]|$)|尻尾|しっぽ|シッポ/u.test(text);
}
function bodyGroup(name) {
  if (['head', 'neck', 'leftEye', 'rightEye', 'jaw'].includes(name)) return 'head';
  if (['hips', 'spine', 'chest', 'upperChest'].includes(name)) return 'torso';
  const side = name.startsWith('left') ? 'left' : name.startsWith('right') ? 'right' : null;
  if (!side) return null;
  if (/Shoulder|Arm|Hand|Thumb|Index|Middle|Ring|Little/.test(name)) return side + 'Arm';
  if (/Leg|Foot|Toes/.test(name)) return side + 'Leg';
  return null;
}
function hitMaterial(hit) {
  return Array.isArray(hit.object.material)
    ? hit.object.material[hit.face?.materialIndex || 0]
    : hit.object.material;
}
function headSurface(hit) {
  const classify = (name) => {
    const text = (name || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
    if (/(?:^|[^a-z])(?:hair[a-z0-9]*|bangs?|fringe)(?:$|[^a-z])|髪|髮|毛髪/u.test(text))
      return 'hair';
    if (
      /(?:^|[^a-z])(?:face[a-z0-9]*|eye[a-z0-9]*|mouth[a-z0-9]*|lash[a-z0-9]*|brow[a-z0-9]*)(?:$|[^a-z])|顔|目|口/u.test(
        text,
      )
    )
      return 'face';
    return null;
  };
  // A triangle's material is more specific than the name of a merged mesh.
  return (
    classify(hitMaterial(hit)?.name) ||
    classify(hit.object.name) ||
    classify(hit.object.geometry.name)
  );
}
function visibleHit(hit) {
  for (let node = hit.object; node; node = node.parent) if (!node.visible) return false;
  const material = hitMaterial(hit);
  return material?.visible !== false && (!material?.transparent || material.opacity > 0.01);
}
export class AvatarPicker {
  constructor() {
    this.raycaster = new Raycaster();
    this.pointer = new Vector2();
  }
  pick(clientX, clientY, canvas, vrm, camera) {
    const rect = canvas.getBoundingClientRect();
    if (!vrm || !camera || !rect.width || !rect.height)
      return { part: 'outside', label: 'outside' };
    this.pointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      (-(clientY - rect.top) / rect.height) * 2 + 1,
    );
    if (Math.abs(this.pointer.x) > 1 || Math.abs(this.pointer.y) > 1)
      return { part: 'outside', label: 'outside' };
    camera.updateWorldMatrix(true, false);
    this.raycaster.setFromCamera(this.pointer, camera);
    return this.intersect(vrm);
  }

  pickRay(origin, direction, vrm) {
    this.raycaster.set(origin, direction);
    return this.intersect(vrm);
  }

  intersect(vrm) {
    vrm.scene.parent?.updateWorldMatrix(true, false);
    vrm.scene.updateMatrixWorld(true);
    vrm.scene.traverse((node) => {
      if (node.isSkinnedMesh) {
        node.skeleton.update();
        node.boundingSphere = null;
        node.boundingBox = null;
      }
    });
    const hit = this.raycaster.intersectObject(vrm.scene, true).find(visibleHit);
    if (!hit) return { part: 'outside', label: 'outside' };
    const map = new Map();
    for (const [name, { node }] of Object.entries(
      vrm.humanoid.rawHumanBones || vrm.humanoid.humanBones,
    )) {
      const group = bodyGroup(name);
      if (group) map.set(node, group);
    }
    const groupFor = (node) => {
      for (; node; node = node.parent) {
        if (tailName(node.name)) return 'tail';
        if (map.has(node)) return map.get(node);
      }
      return null;
    };
    let part = null;
    const mesh = hit.object,
      indices = mesh.geometry.getAttribute('skinIndex'),
      weights = mesh.geometry.getAttribute('skinWeight');
    if (mesh.isSkinnedMesh && indices && weights && hit.face) {
      const vertices = [hit.face.a, hit.face.b, hit.face.c],
        points = vertices.map((index) => mesh.getVertexPosition(index, new Vector3()));
      const bary = new Triangle(...points).getBarycoord(
        mesh.worldToLocal(hit.point.clone()),
        new Vector3(),
      );
      if (bary) {
        const scores = new Map();
        vertices.forEach((vertex, i) => {
          for (let j = 0; j < Math.min(4, indices.itemSize, weights.itemSize); j++) {
            const get = ['getX', 'getY', 'getZ', 'getW'][j],
              group = groupFor(mesh.skeleton.bones[indices[get](vertex)]);
            const weight = weights[get](vertex) * Math.max(0, bary.getComponent(i));
            if (group && weight > 0) scores.set(group, (scores.get(group) || 0) + weight);
          }
        });
        part = [...scores].sort((a, b) => b[1] - a[1])[0]?.[0];
      }
    }
    part = part || groupFor(mesh) || this.nearestPart(hit.point, vrm);
    const surface = headSurface(hit);
    if (
      part === 'tail' ||
      tailName(hitMaterial(hit)?.name) ||
      tailName(mesh.name) ||
      tailName(mesh.geometry.name)
    )
      part = 'tail';
    else if (surface === 'hair' || (part === 'head' && surface === 'face')) part = surface;
    if (part === 'torso') part = this.torsoPart(hit.point, vrm);
    if (['abdomen', 'chest'].includes(part)) part = this.rearRegion(hit.point, vrm) || part;
    else if (
      ['leftLeg', 'rightLeg'].includes(part) &&
      this.rearRegion(hit.point, vrm) === 'buttocks'
    )
      part = 'buttocks';
    return { part: part || 'body', label: LABELS[part] || 'avatar', point: hit.point.clone() };
  }
  rearRegion(point, vrm) {
    const bone = (name) => vrm.humanoid.getRawBoneNode(name),
      hips = bone('hips'),
      top = bone('neck') || bone('head');
    if (!hips || !top) return null;
    const origin = hips.getWorldPosition(new Vector3()),
      up = top.getWorldPosition(new Vector3()).sub(origin),
      length = up.length();
    if (length < 1e-5) return null;
    up.divideScalar(length);
    const offset = point.clone().sub(origin),
      height = offset.dot(up);
    if (height < -length * 0.22) return null;
    let forward;
    const normalized = vrm.humanoid.getNormalizedBoneNode?.('hips');
    if (normalized) {
      forward = new Vector3(0, 0, vrm.meta?.metaVersion === '0' ? -1 : 1).applyQuaternion(
        normalized.getWorldQuaternion(new Quaternion()),
      );
    } else {
      const left = bone('leftUpperLeg'),
        right = bone('rightUpperLeg');
      if (!left || !right) return null;
      forward = left
        .getWorldPosition(new Vector3())
        .sub(right.getWorldPosition(new Vector3()))
        .cross(up);
    }
    forward.addScaledVector(up, -forward.dot(up)).normalize();
    if (offset.dot(forward) >= -length * 0.03) return null;
    return height <= length * 0.12 ? 'buttocks' : 'back';
  }
  torsoPart(point, vrm) {
    const bone = (name) => vrm.humanoid.getRawBoneNode(name);
    const hips = bone('hips'),
      top = bone('neck') || bone('head');
    if (!hips || !top) return 'torso';
    const origin = hips.getWorldPosition(new Vector3()),
      axis = top.getWorldPosition(new Vector3()).sub(origin);
    if (axis.lengthSq() < 1e-10) return 'torso';
    const length = axis.length();
    axis.divideScalar(length);
    const chest = bone('chest') || bone('upperChest');
    const boundary = chest
      ? chest.getWorldPosition(new Vector3()).sub(origin).dot(axis)
      : length * 0.55;
    // Use the posed torso axis rather than screen/world height, including bends.
    return point.clone().sub(origin).dot(axis) >= boundary - 1e-6 ? 'chest' : 'abdomen';
  }
  nearestPart(point, vrm) {
    const segments = {
      head: [['neck', 'head']],
      torso: [
        ['hips', 'spine'],
        ['spine', 'chest'],
        ['chest', 'upperChest'],
        ['upperChest', 'neck'],
      ],
      leftArm: [
        ['leftShoulder', 'leftUpperArm'],
        ['leftUpperArm', 'leftLowerArm'],
        ['leftLowerArm', 'leftHand'],
      ],
      rightArm: [
        ['rightShoulder', 'rightUpperArm'],
        ['rightUpperArm', 'rightLowerArm'],
        ['rightLowerArm', 'rightHand'],
      ],
      leftLeg: [
        ['leftUpperLeg', 'leftLowerLeg'],
        ['leftLowerLeg', 'leftFoot'],
        ['leftFoot', 'leftToes'],
      ],
      rightLeg: [
        ['rightUpperLeg', 'rightLowerLeg'],
        ['rightLowerLeg', 'rightFoot'],
        ['rightFoot', 'rightToes'],
      ],
    };
    let result = null,
      distance = Infinity;
    for (const [group, pairs] of Object.entries(segments))
      for (const [a, b] of pairs) {
        const first = vrm.humanoid.getRawBoneNode(a),
          second = vrm.humanoid.getRawBoneNode(b);
        if (!first || !second) continue;
        const from = first.getWorldPosition(new Vector3()),
          delta = second.getWorldPosition(new Vector3()).sub(from);
        const t = Math.max(
          0,
          Math.min(1, point.clone().sub(from).dot(delta) / (delta.lengthSq() || 1)),
        );
        const d = from.addScaledVector(delta, t).distanceToSquared(point);
        if (d < distance) {
          distance = d;
          result = group;
        }
      }
    return result;
  }
}
export function bindAvatarDoubleClick(canvas, { window, pick, show }) {
  let press = null,
    clicks = [];
  const down = (event) => {
    if (event.button === 0)
      press = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        moved: false,
        modified: event.shiftKey || event.ctrlKey || event.altKey || event.metaKey,
      };
  };
  const move = (event) => {
    if (
      press &&
      event.pointerId === press.id &&
      Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6
    )
      press.moved = true;
  };
  const up = (event) => {
    if (!press || event.pointerId !== press.id) return;
    move(event);
    clicks.push(!press.moved && !press.modified);
    clicks = clicks.slice(-2);
    press = null;
  };
  const cancel = () => {
    press = null;
    clicks = [];
  };
  const double = (event) => {
    if (
      event.button !== 0 ||
      event.shiftKey ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      clicks.length < 2 ||
      clicks.some((ok) => !ok)
    )
      return;
    event.preventDefault();
    show(pick(event.clientX, event.clientY));
    clicks = [];
  };
  canvas.addEventListener('pointerdown', down);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  canvas.addEventListener('dblclick', double);
  return () => {
    canvas.removeEventListener('pointerdown', down);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    canvas.removeEventListener('dblclick', double);
  };
}
