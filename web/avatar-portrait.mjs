import { Box3, Vector3 } from 'three';

// Three standard wheel steps out at OrbitControls' default zoom speed.
export const PORTRAIT_DISTANCE_SCALE = Math.pow(0.95, -3);

function finiteBox(box) {
  return !box.isEmpty() && [...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite);
}

// Blink deltas locate the face even when hair and skin share a single mesh.
// Read neutral vertices; never activate expressions to measure the model.
function blinkBounds(vrm, ignoredMeshes, neck, shoulderWidth) {
  const expression = (name) => vrm.expressionManager?.getExpression(name);
  const expressions = ['blink', 'blinkLeft', 'blinkRight'].map(expression);
  const targets = new Map();
  for (const item of expressions)
    for (const bind of item?.binds || []) {
      for (const mesh of bind.primitives || []) {
        if (ignoredMeshes.includes(mesh.name || mesh.uuid)) continue;
        if (!targets.has(mesh)) targets.set(mesh, new Set());
        targets.get(mesh).add(bind.index);
      }
    }
  const points = [],
    vertex = new Vector3(),
    delta = new Vector3(),
    base = new Vector3();
  for (const [mesh, indices] of targets) {
    const positions = mesh.geometry.attributes.position;
    const morphs = [...indices]
      .map((index) => mesh.geometry.morphAttributes.position?.[index])
      .filter(Boolean);
    if (!positions || !morphs.length) continue;
    for (let index = 0; index < positions.count; index++) {
      const changed = morphs.some((morph) => {
        delta.fromBufferAttribute(morph, index);
        if (!mesh.geometry.morphTargetsRelative)
          delta.sub(base.fromBufferAttribute(positions, index));
        return delta.lengthSq() > shoulderWidth * shoulderWidth * 1e-10;
      });
      if (!changed) continue;
      mesh.getVertexPosition(index, vertex).applyMatrix4(mesh.matrixWorld);
      if (vertex.y >= neck.y && vertex.y <= neck.y + shoulderWidth * 2) points.push(vertex.clone());
    }
  }
  if (points.length < 16) return null;
  // A few stray edited vertices must not drag the facial landmarks sideways.
  const box = new Box3();
  for (const axis of ['x', 'y', 'z']) {
    const values = points.map((point) => point[axis]).sort((a, b) => a - b);
    box.min[axis] = values[Math.floor((values.length - 1) * 0.01)];
    box.max[axis] = values[Math.ceil((values.length - 1) * 0.99)];
  }
  return finiteBox(box) ? box : null;
}

// Measure one neutral facial frame per load. Names and total height play no role.
export function measureAvatarPortrait(vrm, { ignoredMeshes = [] } = {}) {
  vrm.scene.updateMatrixWorld(true);
  const bone = (name) => vrm.humanoid.getRawBoneNode(name);
  const position = (name) => bone(name)?.getWorldPosition(new Vector3());
  const head = bone('head'),
    left = position('leftUpperArm'),
    right = position('rightUpperArm');
  if (!head || !left || !right) return null;
  const shoulderWidth = left.distanceTo(right);
  if (!Number.isFinite(shoulderWidth) || shoulderWidth <= 0) return null;
  const shoulders = left.clone().add(right).multiplyScalar(0.5);
  const neck = position('neck') || shoulders.clone().add(new Vector3(0, shoulderWidth * 0.15, 0));
  const headNodes = new Set();
  head.traverse((node) => headNodes.add(node));
  const headBounds = new Box3(),
    vertex = new Vector3();
  vrm.scene.traverse((mesh) => {
    if (!mesh.isMesh || ignoredMeshes.includes(mesh.name || mesh.uuid)) return;
    const positions = mesh.geometry?.attributes.position;
    if (!positions) return;
    const indices = mesh.geometry.attributes.skinIndex,
      weights = mesh.geometry.attributes.skinWeight;
    let attached = false;
    for (let node = mesh; node; node = node.parent)
      if (headNodes.has(node)) {
        attached = true;
        break;
      }
    if (!attached && (!mesh.isSkinnedMesh || !indices || !weights)) return;
    for (let index = 0; index < positions.count; index++) {
      if (!attached) {
        let influence = 0;
        for (let component = 0; component < 4; component++) {
          if (headNodes.has(mesh.skeleton.bones[indices.getComponent(index, component)]))
            influence += weights.getComponent(index, component);
        }
        if (influence < 0.5) continue;
      }
      mesh.getVertexPosition(index, vertex).applyMatrix4(mesh.matrixWorld);
      if (vertex.y >= neck.y) headBounds.expandByPoint(vertex);
    }
  });
  if (!finiteBox(headBounds)) return null;
  const blink = blinkBounds(vrm, ignoredMeshes, neck, shoulderWidth);
  const leftEye = position('leftEye'),
    rightEye = position('rightEye');
  const eyes = leftEye && rightEye ? leftEye.clone().add(rightEye).multiplyScalar(0.5) : null;
  const usableEyes = eyes && eyes.y > neck.y && eyes.y < neck.y + shoulderWidth * 2;
  let focus, eyeWidth;
  if (blink) {
    focus = blink.getCenter(new Vector3());
    eyeWidth = blink.max.x - blink.min.x;
    if (usableEyes) {
      focus.x = eyes.x;
      focus.y = eyes.y;
    }
  } else if (usableEyes) {
    focus = eyes.clone();
    eyeWidth = leftEye.distanceTo(rightEye) * 2.5;
    focus.z = headBounds.max.z;
  } else {
    focus = head.getWorldPosition(new Vector3());
    focus.y += (focus.y - neck.y) * 0.6;
    focus.z = headBounds.max.z;
    eyeWidth = Math.min((headBounds.max.x - headBounds.min.x) * 0.55, shoulderWidth);
  }
  // Eye-to-neck height and the eyelid region limit each other, keeping long necks,
  // large hairstyles and narrow realistic eyes from inflating the frame.
  const faceScale = Math.min(focus.y - neck.y, eyeWidth * 0.9);
  if (!Number.isFinite(faceScale) || faceScale <= 0) return null;
  const height = Math.max(faceScale * 4.2, shoulderWidth * 1.25);
  const width = Math.max(shoulderWidth * 1.15, eyeWidth * 1.65);
  const bounds = new Box3(
    new Vector3(
      focus.x - width / 2,
      focus.y - height * 0.55,
      Math.min(focus.z - faceScale * 1.5, left.z, right.z),
    ),
    new Vector3(
      focus.x + width / 2,
      focus.y + height * 0.45,
      Math.max(focus.z + faceScale * 0.4, left.z, right.z),
    ),
  );
  return finiteBox(bounds) ? { bounds, focus } : null;
}

// Fit the anatomical frame with the eyes at 54% of screen height at every angle.
export function fitAvatarPortrait(
  { bounds, focus },
  { fov, aspect, direction = new Vector3(0, 0, 1) },
) {
  const forward = direction.clone().normalize();
  const right = new Vector3().crossVectors(new Vector3(0, 1, 0), forward);
  if (right.lengthSq() < 1e-10) right.set(1, 0, 0);
  else right.normalize();
  const up = new Vector3().crossVectors(forward, right).normalize();
  const tanY = Math.tan((fov * Math.PI) / 360),
    tanX = tanY * Math.max(aspect, 0.01),
    eyeOffset = 0.08;
  let distance = 0;
  for (const x of [bounds.min.x, bounds.max.x])
    for (const y of [bounds.min.y, bounds.max.y])
      for (const z of [bounds.min.z, bounds.max.z]) {
        const relative = new Vector3(x, y, z).sub(focus),
          depth = relative.dot(forward),
          vertical = relative.dot(up) / tanY;
        distance = Math.max(
          distance,
          depth + Math.abs(relative.dot(right)) / tanX,
          (depth + vertical) / (1 - eyeOffset),
          (depth - vertical) / (1 + eyeOffset),
        );
      }
  distance *= PORTRAIT_DISTANCE_SCALE;
  const target = focus.clone().addScaledVector(up, -eyeOffset * tanY * distance);
  return { target, distance };
}
