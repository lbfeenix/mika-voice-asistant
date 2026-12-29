import * as THREE from 'three';

export function statusPanel(canvas) {
  canvas.width = 1024;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  // Exception: the in-world label is measured in metres and rasterized for stereo viewing.
  ctx.font = '38px system-ui';
  ctx.textAlign = 'center';
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(0.82, 0.115),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false }),
  );
  panel.renderOrder = 1000;
  panel.position.set(0, -0.33, -1.35);
  panel.frustumCulled = false;
  panel.visible = false;
  let notice = '';
  let expires = 0;
  panel.show = (text) => {
    notice = text;
    expires = performance.now() + 4000;
  };

  let previous = '';
  panel.update = (recording) => {
    if (recording || performance.now() >= expires) notice = '';
    panel.visible = !!recording || !!notice;
    const value = recording ? null : notice;
    if (!panel.visible || value === previous) return;
    previous = value;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.beginPath();
    if (recording) {
      ctx.arc(canvas.width / 2, canvas.height / 2, 22, 0, Math.PI * 2);
      ctx.fillStyle = '#ff3838';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      map.needsUpdate = true;
      return;
    }
    ctx.fillStyle = 'rgba(20,25,24,0.88)';
    ctx.roundRect(0, 0, 1024, 144, 36);
    ctx.fill();
    ctx.fillStyle = '#f3f5ef';
    const words = value.split(' ');
    let first = words.shift();
    while (words.length && ctx.measureText(first + ' ' + words[0]).width < 950)
      first += ' ' + words.shift();
    ctx.fillText(first, 512, words.length ? 60 : 85, 950);
    if (words.length) ctx.fillText(words.join(' '), 512, 108, 950);
    map.needsUpdate = true;
  };
  return panel;
}
