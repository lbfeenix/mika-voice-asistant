import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function bindMobileAvatar(canvas, camera, onTap) {
  const controls = new OrbitControls(camera, canvas);
  controls.maxPolarAngle = Math.PI * 0.72;
  const fingers = new Set();
  let tap = null;

  function withinTap(event) {
    return (
      tap &&
      tap.id === event.pointerId &&
      Math.hypot(event.clientX - tap.x, event.clientY - tap.y) <= 8
    );
  }

  canvas.addEventListener('pointerdown', (event) => {
    fingers.add(event.pointerId);
    tap =
      fingers.size === 1 && event.button === 0
        ? { id: event.pointerId, x: event.clientX, y: event.clientY, start: event.timeStamp }
        : null;
  });
  canvas.addEventListener('pointermove', (event) => {
    // OrbitControls listens on the document. Keep the camera still during tap jitter.
    if (withinTap(event)) event.stopPropagation();
    else tap = null;
  });
  canvas.addEventListener('pointercancel', (event) => {
    fingers.delete(event.pointerId);
    tap = null;
  });
  canvas.addEventListener('pointerup', (event) => {
    fingers.delete(event.pointerId);
    const tapped = withinTap(event) && event.timeStamp - tap.start <= 450;
    tap = null;
    if (tapped) onTap(event.clientX, event.clientY);
  });
  return controls;
}
