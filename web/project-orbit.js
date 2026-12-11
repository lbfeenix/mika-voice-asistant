(() => {
  'use strict';
  const cloneTemplate = (id) =>
    document.getElementById(id).content.firstElementChild.cloneNode(true);

  const layer = document.getElementById('projectOrbit');
  const canvas = document.getElementById('projectOrbitCanvas');
  const controls = document.getElementById('projectOrbitControls');
  const t = (text) => window.HlasI18n?.t(text) ?? text;
  const styles = {
    conversation: { radius: 0.076, icon: 'chat-circle-dots', type: 'Conversation' },
    memory: { radius: 0.076, icon: 'books', type: 'Memory' },
    project: { radius: 0.076, icon: 'folder-open', type: 'Project' },
    topic: { radius: 0.076, icon: 'tag', type: 'Topic' },
  };
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const directions = Array.from({ length: 192 }, (_, index) => {
    const z = (2 * (index + 0.5)) / 192 - 1;
    const ring = Math.sqrt(1 - z * z);
    return [ring * Math.cos(index * goldenAngle), ring * Math.sin(index * goldenAngle), z];
  });
  const angles = Array.from({ length: 25 }, (_, index) => {
    const angle = (index / 24) * Math.PI * 2;
    return [Math.cos(angle), Math.sin(angle)];
  });
  const minute = 60_000;
  const activityWindow = 30 * 24 * 60 * minute;
  const transitionDuration = 2400;
  const minimumDistance = 0.72;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const origin = [0, 0, 0];
  let context,
    items = [],
    active = false,
    mode,
    paintKey,
    palette,
    avatarFrame;

  function jitter(key) {
    let hash = 2166136261;
    for (const character of key) hash = Math.imul(hash ^ character.codePointAt(0), 16777619);
    return (hash >>> 0) / 4294967295 - 0.5;
  }

  function place(placed, key, radius) {
    const distance = 0.47 + jitter(key) * 0.065;
    if (!placed.length) return [-0.57 * distance, -0.57 * distance, Math.sqrt(0.3502) * distance];

    let bestPoint;
    let bestClearance = -Infinity;
    for (const direction of directions) {
      const point = direction.map((axis) => axis * distance);
      const [x, y, z] = point;
      const perspective = window.JarvisMath?.perspectiveScale(z) ?? 1;
      const screen = [x * perspective, y * perspective];
      // The reference view fits inside the shorter viewport edge at the default zoom.
      if (Math.max(Math.abs(screen[0]), Math.abs(screen[1])) + radius * perspective > 0.515)
        continue;
      let spatialClearance = Infinity;
      let screenClearance = Math.hypot(...screen) - radius * perspective - 0.19;
      for (const neighbor of placed) {
        const [nx, ny, nz] = neighbor.maxPoint;
        const factor = window.JarvisMath?.perspectiveScale(nz) ?? 1;
        const separation = Math.hypot(screen[0] - nx * factor, screen[1] - ny * factor);
        const space = Math.hypot(x - nx, y - ny, z - nz);
        spatialClearance = Math.min(spatialClearance, space - radius - neighbor.maxRadius);
        screenClearance = Math.min(
          screenClearance,
          separation - radius * perspective - neighbor.maxRadius * factor,
        );
      }
      const clearance = spatialClearance + 2 * Math.min(0, screenClearance - 0.06);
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

  let itemsLoaded = false;

  function activityAt(timestamp, now) {
    return Number.isFinite(timestamp)
      ? 1 - Math.min(1, Math.max(0, now - timestamp) / activityWindow)
      : 0;
  }

  function updateGeometry(item, activityTime, frameTime) {
    const target = activityAt(item.timestamp, activityTime);
    const progress = reducedMotion?.matches
      ? 1
      : Math.min(1, (frameTime - item.changedAt) / transitionDuration);
    const blend = progress ** 2 * (3 - 2 * progress);
    const activity = item.from + (target - item.from) * blend;
    if (activity === item.activity && item.point) return false;
    item.activity = activity;
    item.radius = item.maxRadius * (0.62 + 0.38 * activity);
    const distance = minimumDistance + (1 - minimumDistance) * activity;
    item.point = item.maxPoint.map((axis) => axis * distance);
    item.rings = mesh(item.point, item.radius);
    return true;
  }

  function setItems(entries, activate) {
    const next = entries.map((entry) => ({
      ...entry,
      key: `knowledge:${entry.topic}:${entry.kind}`,
      activate,
      tooltip: `${t(styles[entry.kind].type)} - ${entry.label}`,
    }));
    const previous = new Map(items.map((item) => [item.key, item]));
    const entriesByKey = new Map(next.map((entry) => [entry.key, entry]));
    const placed = items.filter((item) => entriesByKey.has(item.key));
    const now = Date.now();
    const frameTime = performance.now();
    items = [];
    for (const [key, entry] of entriesByKey) {
      const { topic, kind, label, tooltip } = entry;
      const style = styles[kind];
      let item = previous.get(key);
      const timestamp = Date.parse(entry.updatedAt) || 0;
      if (!item) {
        const button = cloneTemplate('projectOrbTemplate');
        button.firstElementChild.className = 'ph-light ph-' + style.icon;
        controls.append(button);
        const maxPoint = place(placed, key, style.radius);
        const animate = itemsLoaded && active;
        item = {
          key,
          button,
          maxPoint,
          maxRadius: style.radius,
          timestamp,
          from: animate ? 0 : activityAt(timestamp, now),
          changedAt: animate ? frameTime : -Infinity,
        };
        placed.push(item);
      } else if (item.timestamp !== timestamp) {
        item.timestamp = timestamp;
        item.from = item.activity ?? activityAt(timestamp, now);
        item.changedAt = frameTime;
      }
      previous.delete(key);
      const { button } = item;
      item.entry = entry;
      button.lastElementChild.textContent = label;
      button.title = tooltip;
      button.setAttribute('aria-label', label);
      button.onclick = () => entry.activate(topic, kind, button);
      items.push(item);
    }
    itemsLoaded = true;
    for (const { button } of previous.values()) button.remove();
    if (!items.length) layer.hidden = true;
    paintKey = undefined;
    window.dispatchEvent(new Event('hlas:orbit-items'));
  }

  function hasItems() {
    return items.length > 0;
  }

  function enable(value) {
    if (active === value) return;
    active = value;
    paintKey = undefined;
    if (!active) {
      avatarFrame = undefined;
      layer.hidden = true;
      canvas.width = canvas.height = 1;
    }
  }

  function avatarDepthUnit(project, center, offset) {
    // Measure the camera-space depth gradient in the orbit's own units.
    const step = 0.01;
    const components = [0, 1, 2].map((axis) => {
      const sample = [...offset];
      sample[axis] += step;
      const point = project(sample);
      if (point) return (point.depth - center.depth) / step;
      sample[axis] = offset[axis] - step;
      const opposite = project(sample);
      return opposite ? (center.depth - opposite.depth) / step : 0;
    });
    return Math.hypot(...components) || 1;
  }

  function updateBalloon(item, target, dt, reset) {
    const previous = item.balloon;
    if (reset || !previous) {
      item.balloon = { offset: [...target], velocity: [...origin] };
      return !previous || previous.offset.some((value, axis) => value !== target[axis]);
    }

    // Underdamped spring with a slightly different swing period for each bubble.
    const frequency = 9 + 3 * jitter(item.key);
    const damping = frequency * 0.8;
    const fade = Math.exp(-damping * dt);
    const cos = Math.cos(frequency * dt);
    const sin = Math.sin(frequency * dt);
    const { offset, velocity } = previous;
    let changed = false;
    for (let axis = 0; axis < 3; axis++) {
      const gap = offset[axis] - target[axis];
      const wave = (velocity[axis] + damping * gap) / frequency;
      const nextGap = fade * (gap * cos + wave * sin);
      const speed = fade * (velocity[axis] * cos - (frequency * gap + damping * wave) * sin);
      const settled = Math.abs(nextGap) < 0.0001 && Math.abs(speed) < 0.001;
      const next = settled ? target[axis] : target[axis] + nextGap;
      changed ||= next !== offset[axis];
      offset[axis] = next;
      velocity[axis] = settled ? 0 : speed;
    }
    return changed;
  }

  function paint(view, width, height, revision, project, head) {
    if (!active || !items.length || !width || !height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const key = `${view}/${width}/${height}/${ratio}/${revision}`;
    const activityTime = Math.floor(Date.now() / minute) * minute;
    const frameTime = performance.now();
    const avatar = view === 'avatar' && head;
    const headOffset = avatar ? head.offset : origin;
    const animate = avatar && !reducedMotion?.matches;
    const dt = avatarFrame ? (frameTime - avatarFrame.time) / 1000 : 0;
    const reset = !animate || avatarFrame?.layout !== head?.layout || dt > 0.25;
    const headChanged =
      avatar &&
      (!avatarFrame || headOffset.some((value, axis) => value !== avatarFrame.offset[axis]));
    avatarFrame = avatar
      ? { layout: head.layout, time: frameTime, offset: [...headOffset] }
      : undefined;
    let geometryChanged = false;
    for (const item of items) {
      if (updateGeometry(item, activityTime, frameTime)) geometryChanged = true;
      if (avatar && updateBalloon(item, headOffset, dt, reset)) geometryChanged = true;
    }
    if (key === paintKey && !geometryChanged && !headChanged) return;
    const center = project(headOffset);
    const depthUnit =
      center && view === 'avatar' ? avatarDepthUnit(project, center, headOffset) : 1;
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
      palette = {
        accent: style.getPropertyValue('--accent').trim(),
        glint: style.getPropertyValue('--orb-glint').trim(),
        glass: style.getPropertyValue('--orb-glass').trim(),
        shadow: style.getPropertyValue('--orb-shadow').trim(),
        rim: style.getPropertyValue('--orb-rim').trim(),
        outline: style.getPropertyValue('--orb-outline').trim(),
      };
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const bubbles = [];
    for (const item of items) {
      const offset = avatar ? item.balloon.offset : origin;
      const projectBubble = avatar
        ? ([x, y, z]) => project([x + offset[0], y + offset[1], z + offset[2]])
        : project;
      const projectedCenter = projectBubble(item.point);
      if (!projectedCenter) {
        item.button.hidden = true;
        continue;
      }
      const restCenter = avatar ? project(offset) : center;
      const scale =
        projectedCenter.bubbleScale ??
        Math.min(projectedCenter.scale, projectedCenter.maxBubbleScale ?? projectedCenter.scale);
      const meshScale = scale / projectedCenter.scale;
      // Use the same zoom compensation for the avatar bubble's size and distance from the head.
      const point =
        avatar && restCenter && meshScale !== 1
          ? {
              ...projectedCenter,
              x: restCenter.x + (projectedCenter.x - restCenter.x) * meshScale,
              y: restCenter.y + (projectedCenter.y - restCenter.y) * meshScale,
            }
          : projectedCenter;
      const radius = Math.max(12, item.radius * scale);
      const visible =
        point.x + radius > 0 &&
        point.x - radius < width &&
        point.y + radius > 0 &&
        point.y - radius < height;
      item.button.hidden = !visible;
      const depth = restCenter ? (point.depth - restCenter.depth) / depthUnit : 0;
      const rear = Math.min(1, Math.max(0, -depth / (Math.hypot(...item.point) * 0.8)));
      const opacity = 1 - 0.75 * rear;
      bubbles.push({
        item,
        point,
        radius,
        opacity,
        restCenter,
        projectBubble,
        projectedCenter,
        meshScale,
        visible,
      });
    }
    // Both projection adapters return a depth that grows towards the viewer.
    bubbles.sort((a, b) => a.point.depth - b.point.depth);
    for (const { point, radius, opacity, restCenter } of bubbles)
      drawLink(center, point, radius, opacity, avatar ? restCenter : null);
    bubbles
      .filter(({ visible }) => visible)
      .forEach(
        ({ item, point, radius, opacity, projectedCenter, meshScale, projectBubble }, index) => {
          drawBubble(point, radius, item, projectBubble, opacity, projectedCenter, meshScale);
          item.button.style.left = `${point.x}px`;
          item.button.style.top = `${point.y}px`;
          item.button.style.width = item.button.style.height = `${Math.max(32, radius * 2)}px`;
          item.button.style.zIndex = index + 1;
          item.button.firstElementChild.style.setProperty('--orb-depth-opacity', opacity);
          item.button.lastElementChild.style.setProperty('--orb-depth-opacity', opacity);
        },
      );
  }

  function drawLink(center, point, radius, opacity, restCenter) {
    if (!center) return;
    const dx = point.x - center.x,
      dy = point.y - center.y;
    const length = Math.hypot(dx, dy);
    if (length <= radius + 16) return;
    const centerRadius = mode === 'jarvis' ? window.JarvisMath?.planetLimbRadius : 0.17;
    const start = Math.min(length * 0.52, center.scale * (centerRadius ?? 0.17));
    const end = length - radius;
    if (end <= start) return;
    const ux = dx / length;
    const uy = dy / length;
    const span = end - start;
    const startX = center.x + ux * start;
    const startY = center.y + uy * start;
    const endX = center.x + ux * end;
    const endY = center.y + uy * end;
    context.beginPath();
    context.moveTo(startX, startY);
    if (mode === 'avatar') {
      const lag = restCenter ? (restCenter.y - center.y) * ux - (restCenter.x - center.x) * uy : 0;
      const bend = Math.max(-span * 0.22, Math.min(span * 0.22, 0.08 * span - lag * 0.55));
      context.bezierCurveTo(
        startX + (ux * span) / 3 - uy * bend,
        startY + (uy * span) / 3 + ux * bend,
        endX - (ux * span) / 3 + uy * bend * 0.65,
        endY - (uy * span) / 3 - ux * bend * 0.65,
        endX,
        endY,
      );
    } else {
      context.lineTo(endX, endY);
    }
    context.strokeStyle = palette.accent;
    context.lineWidth = 1;
    context.globalAlpha = 0.42 * opacity;
    if (mode === 'jarvis') context.setLineDash([2, 5]);
    context.stroke();
    context.setLineDash([]);
    context.globalAlpha = 1;
  }

  function drawBubble({ x, y }, radius, item, project, opacity, projectedCenter, meshScale) {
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
    context.strokeStyle = palette.outline;
    context.globalAlpha = 0.8 * opacity;
    context.lineWidth = 1.6;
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
        const meshX = x + (projected.x - projectedCenter.x) * meshScale;
        const meshY = y + (projected.y - projectedCenter.y) * meshScale;
        if (started) context.lineTo(meshX, meshY);
        else context.moveTo(meshX, meshY);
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
    getEntries: () => items.map(({ entry }) => entry),
    hasItems,
    enable,
    paint,
    setItems,
    get active() {
      return active;
    },
  };
})();
