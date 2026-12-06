(() => {
  'use strict';
  const cloneTemplate = (id) =>
    document.getElementById(id).content.firstElementChild.cloneNode(true);

  const layer = document.getElementById('projectOrbit');
  const canvas = document.getElementById('projectOrbitCanvas');
  const controls = document.getElementById('projectOrbitControls');
  const styles = {
    conversation: { radius: 0.076, icon: 'chat-circle-dots' },
    decision: { radius: 0.057, icon: 'check-circle' },
    memory: { radius: 0.076, icon: 'books' },
    project: { radius: 0.076, icon: 'folder-open' },
    source: { radius: 0.057, icon: 'paperclip' },
    step: { radius: 0.057, icon: 'list-checks' },
    topic: { radius: 0.076, icon: 'tag' },
  };
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const directions = Array.from({ length: 192 }, (_, index) => {
    const z = (index / 191 - 0.5) * 1.64;
    const ring = Math.sqrt(1 - z * z);
    return [ring * Math.cos(index * goldenAngle), ring * Math.sin(index * goldenAngle), z];
  });
  const angles = Array.from({ length: 25 }, (_, index) => {
    const angle = (index / 24) * Math.PI * 2;
    return [Math.cos(angle), Math.sin(angle)];
  });
  let context,
    items = [],
    active = false,
    mode,
    paintKey,
    palette;

  function jitter(key) {
    let hash = 2166136261;
    for (const character of key) hash = Math.imul(hash ^ character.codePointAt(0), 16777619);
    return (hash >>> 0) / 4294967295 - 0.5;
  }

  function place(placed, key, radius) {
    const distance = 0.47 + jitter(key) * 0.065;
    if (!placed.length) return [-0.66 * distance, -0.66 * distance, Math.sqrt(0.1288) * distance];

    let bestPoint;
    let bestClearance = -Infinity;
    for (const direction of directions) {
      const point = direction.map((axis) => axis * distance);
      const [x, y, z] = point;
      const perspective = window.JarvisMath?.perspectiveScale(z) ?? 1;
      const screen = [x * perspective, y * perspective];
      const planetClearance = Math.hypot(...screen) - radius * perspective - 0.19;
      // The reference view fits inside the shorter viewport edge at the default zoom.
      if (Math.max(Math.abs(screen[0]), Math.abs(screen[1])) + radius * perspective > 0.515)
        continue;
      let clearance = planetClearance;
      for (const neighbor of placed) {
        const [nx, ny, nz] = neighbor.point;
        const factor = window.JarvisMath?.perspectiveScale(nz) ?? 1;
        const separation = Math.hypot(screen[0] - nx * factor, screen[1] - ny * factor);
        const space = Math.hypot(x - nx, y - ny, z - nz);
        clearance = Math.min(
          clearance,
          separation - radius * perspective - neighbor.radius * factor,
          space - radius - neighbor.radius,
        );
      }
      if (clearance > bestClearance) {
        bestPoint = point;
        bestClearance = clearance;
      }
    }
    return bestPoint;
  }

  function mesh(point, radius) {
    return [0, 1, 2].map((axis) =>
      angles.map(([cos, sin]) => {
        const vertex = [...point];
        vertex[(axis + 1) % 3] += cos * radius * 0.88;
        vertex[(axis + 2) % 3] += sin * radius * 0.88;
        return vertex;
      }),
    );
  }

  const groups = new Map();

  function setItems(entries, activate, group = 'project') {
    groups.set(
      group,
      entries.map((entry) => ({ ...entry, group, activate })),
    );
    const old = items;
    const previous = new Map(old.map((item) => [item.key, item]));
    items = [];
    let sameLayout = true;
    for (const entry of [...groups.values()].flat()) {
      const { topic, kind, label, project } = entry;
      const key = entry.group + ':' + topic + ':' + kind;
      const style = styles[kind];
      let button = previous.get(key)?.button;
      if (!button) {
        button = cloneTemplate('projectOrbTemplate');
        button.setAttribute(
          'aria-controls',
          entry.group === 'knowledge' ? 'knowledgeDialog' : 'projectBubbleEditor',
        );
        button.firstElementChild.className = 'ph-light ph-' + style.icon;
        controls.append(button);
      }
      previous.delete(key);
      button.lastElementChild.textContent = label;
      button.title = project ? `${label} · ${project}` : label;
      button.setAttribute('aria-label', button.title);
      button.onclick = () => entry.activate(topic, kind, button);
      const prior = old[items.length];
      sameLayout &&= prior?.key === key;
      const point = sameLayout ? prior.point : place(items, key, style.radius);
      const rings = sameLayout ? prior.rings : mesh(point, style.radius);
      items.push({ key, kind, point, button, radius: style.radius, rings });
    }
    for (const { button } of previous.values()) button.remove();
    if (!items.length) layer.hidden = true;
    paintKey = undefined;
  }

  function hasItems() {
    return items.length > 0;
  }

  function enable(value) {
    if (active === value) return;
    active = value;
    paintKey = undefined;
    if (!active) {
      layer.hidden = true;
      canvas.width = canvas.height = 1;
    }
  }

  function avatarDepthUnit(project, center) {
    // Measure the camera-space depth gradient in the orbit's own units.
    const step = 0.01;
    const components = [0, 1, 2].map((axis) => {
      const sample = [0, 0, 0];
      sample[axis] = step;
      const point = project(sample);
      if (point) return (point.depth - center.depth) / step;
      sample[axis] = -step;
      const opposite = project(sample);
      return opposite ? (center.depth - opposite.depth) / step : 0;
    });
    return Math.hypot(...components) || 1;
  }

  function paint(view, width, height, revision, project) {
    if (!active || !items.length || !width || !height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const key = `${view}/${width}/${height}/${ratio}/${revision}`;
    if (key === paintKey) return;
    const center = project([0, 0, 0]);
    const depthUnit = center && view === 'avatar' ? avatarDepthUnit(project, center) : 1;
    context ||= canvas.getContext('2d');
    if (!context) return;
    paintKey = key;
    mode = view;
    layer.hidden = false;
    const pixelsWide = Math.round(width * ratio),
      pixelsHigh = Math.round(height * ratio);
    if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
      canvas.width = pixelsWide;
      canvas.height = pixelsHigh;
    }
    if (!palette) {
      const style = getComputedStyle(document.documentElement);
      const hue = style.getPropertyValue('--hue').trim() || '100';
      palette = {
        accent: style.getPropertyValue('--accent').trim(),
        glint: `hsl(${hue} 68% 58%)`,
        shadow: `hsl(${hue} 42% 12%)`,
        glass: `hsl(${hue} 48% 16%)`,
        rim: `hsl(${hue} 70% 53%)`,
      };
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const bubbles = [];
    for (const item of items) {
      const point = project(item.point);
      const radius = point ? Math.max(12, item.radius * point.scale) : 0;
      const visible =
        point &&
        point.x + radius > 0 &&
        point.x - radius < width &&
        point.y + radius > 0 &&
        point.y - radius < height;
      item.button.hidden = !visible;
      if (visible) {
        const depth = center ? (point.depth - center.depth) / depthUnit : 0;
        const rear = Math.min(1, Math.max(0, -depth / (Math.hypot(...item.point) * 0.8)));
        const opacity = 1 - 0.75 * rear;
        bubbles.push({ item, point, radius, opacity });
      }
    }
    // Both projection adapters return a depth that grows towards the viewer.
    bubbles.sort((a, b) => a.point.depth - b.point.depth);
    for (const { point, radius, opacity } of bubbles) drawLink(center, point, radius, opacity);
    bubbles.forEach(({ item, point, radius, opacity }, index) => {
      drawBubble(point, radius, item, project, opacity);
      item.button.style.left = `${point.x}px`;
      item.button.style.top = `${point.y}px`;
      item.button.style.width = item.button.style.height = `${Math.max(32, radius * 2)}px`;
      item.button.style.zIndex = index + 1;
      item.button.style.opacity = opacity;
    });
  }

  function drawLink(center, point, radius, opacity) {
    if (!center) return;
    const dx = point.x - center.x,
      dy = point.y - center.y;
    const length = Math.hypot(dx, dy);
    if (length <= radius + 16) return;
    const start = Math.min(length * 0.52, center.scale * 0.17);
    const end = length - radius;
    if (end <= start) return;
    context.beginPath();
    context.moveTo(center.x + (dx * start) / length, center.y + (dy * start) / length);
    context.lineTo(center.x + (dx * end) / length, center.y + (dy * end) / length);
    context.strokeStyle = palette.accent;
    context.lineWidth = 1;
    context.globalAlpha = 0.42 * opacity;
    context.setLineDash([2, 5]);
    context.stroke();
    context.setLineDash([]);
    context.globalAlpha = 1;
  }

  function drawBubble({ x, y }, radius, item, project, opacity) {
    const fill = context.createRadialGradient(
      x - radius * 0.32,
      y - radius * 0.38,
      0,
      x,
      y,
      radius,
    );
    fill.addColorStop(0, palette.glint);
    fill.addColorStop(0.23, palette.glass);
    fill.addColorStop(0.53, palette.shadow);
    fill.addColorStop(0.83, palette.glass);
    fill.addColorStop(1, palette.rim);
    context.beginPath();
    context.arc(x, y, radius, 0, 2 * Math.PI);
    context.fillStyle = fill;
    context.globalAlpha = 0.86 * opacity;
    context.fill();
    context.strokeStyle = palette.rim;
    context.lineWidth = item.kind === 'project' ? 1.5 : 1;
    context.stroke();
    context.strokeStyle = palette.glint;
    context.globalAlpha = 0.25 * opacity;
    context.lineWidth = 0.8;
    context.save();
    context.clip();
    for (const ring of item.rings) {
      context.beginPath();
      let started = false;
      for (const vertex of ring) {
        const projected = project(vertex);
        if (!projected) {
          started = false;
          continue;
        }
        if (started) context.lineTo(projected.x, projected.y);
        else context.moveTo(projected.x, projected.y);
        started = true;
      }
      context.stroke();
    }
    context.restore();
    context.globalAlpha = 1;
  }

  controls.addEventListener(
    'wheel',
    (event) => {
      const target = document.getElementById(mode === 'jarvis' ? 'jarvisAvatar' : 'avatarCanvas');
      if (!target || target.hidden) return;
      if (!target.dispatchEvent(new WheelEvent('wheel', event))) event.preventDefault();
    },
    { passive: false },
  );
  new MutationObserver(() => {
    palette = undefined;
    paintKey = undefined;
  }).observe(document.documentElement, { attributeFilter: ['data-color', 'data-theme'] });

  window.HlasProjectOrbit = {
    hasItems,
    enable,
    paint,
    setItems,
    get active() {
      return active;
    },
  };
})();
