const branches = { memory: 'Memory', project: 'Projects', topic: 'Topics' };
const icons = { root: 'graph', memory: 'books', project: 'folder-open', topic: 'tag' };
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const leafRadius = 0.46;
const shellSpacing = 1.35;
const fullCircle = 2 * Math.PI;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
const origin = { x: 0, y: 0, z: 0 };
const meshAngles = Array.from({ length: 25 }, (_, index) => (index / 24) * fullCircle);

function itemShells(items) {
  const shells = [];
  let offset = 0;
  while (offset < items.length) {
    const level = shells.length + 1;
    const distance = level * shellSpacing;
    const capacity = 6 * level ** 2;
    const members = items.slice(offset, offset + capacity);
    shells.push({ distance, members });
    offset += members.length;
  }
  return shells;
}

export function sphereDirections(count, phase = 0) {
  return Array.from({ length: count }, (_, index) => {
    const z = 1 - (2 * (index + 0.5)) / count;
    const radius = Math.sqrt(1 - z * z);
    const angle = phase + index * goldenAngle;
    return { x: radius * Math.cos(angle), y: radius * Math.sin(angle), z };
  });
}

// Every parent has concentric spherical shells of children, with a Fibonacci
// distribution over each shell's entire surface.
export function knowledgeNodes(data, labels = branches) {
  const root = { id: 'root', label: 'Knowledge', radius: 0.72, x: 0, y: 0, z: 0 };
  const groups = Object.entries(labels).map(([kind, label]) => ({
    kind,
    label,
    shells: itemShells(data[kind] ?? []),
    count: data[kind]?.length ?? 0,
  }));
  const spread = Math.max(
    0,
    ...groups.map(({ count, shells }) => (count > 1 ? shells.at(-1).distance : 0)),
  );
  const distance = Math.max(2.2, spread * 1.45 + 1.25);
  const directions = sphereDirections(groups.length, -Math.PI / 2);
  return [
    root,
    ...groups.flatMap(({ kind, label, count, shells }, index) => {
      const direction = directions[index];
      const category = {
        id: kind,
        parent: root.id,
        kind,
        label,
        count,
        radius: 0.6,
        x: direction.x * distance,
        y: direction.y * distance,
        z: direction.z * distance,
      };
      return [
        category,
        ...shells.flatMap(({ distance, members }, shellIndex) => {
          const positions =
            members.length === 1
              ? [direction]
              : sphereDirections(members.length, index * goldenAngle + shellIndex * 0.7);
          return members.map((item, index) => {
            const position = positions[index];
            return {
              id: `${kind}:${item.id}`,
              parent: category.id,
              kind,
              item,
              label: item.system ? 'Memories' : item.title,
              x: category.x + position.x * distance,
              y: category.y + position.y * distance,
              z: category.z + position.z * distance,
              radius: leafRadius,
            };
          });
        }),
      ];
    }),
  ];
}

export function rotatePoint(node, { yaw, pitch, pivot = origin, anchor = origin }) {
  const dx = node.x - pivot.x,
    dy = node.y - pivot.y,
    dz = node.z - pivot.z;
  const x = dx * Math.cos(yaw) + dz * Math.sin(yaw);
  const depth = dz * Math.cos(yaw) - dx * Math.sin(yaw);
  return {
    x: x + anchor.x,
    y: dy * Math.cos(pitch) - depth * Math.sin(pitch) + anchor.y,
    z: depth * Math.cos(pitch) + dy * Math.sin(pitch) + anchor.z,
  };
}

export function projectNode(node, camera) {
  const { scale, extent, center, pivot = origin, anchor = origin } = camera;
  const { x, y, z } = rotatePoint(node, camera);
  const perspective = 1 / Math.max(0.35, 1 - (z / extent) * 0.45);
  const distance = Math.hypot(node.x - pivot.x, node.y - pivot.y, node.z - pivot.z);
  const rear = clamp(-(z - anchor.z) / Math.max(0.6, distance * 0.8), 0, 1);
  return {
    x: center.x + x * scale * perspective,
    y: center.y + y * scale * perspective,
    z,
    scale: scale * perspective,
    radius: node.radius * scale * perspective,
    opacity: 1 - 0.75 * rear,
  };
}

export function linkEndpoints(parent, child) {
  const dx = child.x - parent.x;
  const dy = child.y - parent.y;
  const length = Math.hypot(dx, dy);
  if (length <= parent.radius + child.radius) return null;
  const ux = dx / length;
  const uy = dy / length;
  return [
    [parent.x + ux * parent.radius, parent.y + uy * parent.radius],
    [child.x - ux * child.radius, child.y - uy * child.radius],
  ];
}

function mesh(node) {
  const point = [node.x, node.y, node.z];
  return [0, 1, 2].map((axis) =>
    meshAngles.map((angle) => {
      const vertex = [...point];
      vertex[(axis + 1) % 3] += Math.cos(angle) * node.radius * 0.88;
      vertex[(axis + 2) % 3] += Math.sin(angle) * node.radius * 0.88;
      return { x: vertex[0], y: vertex[1], z: vertex[2], radius: 0 };
    }),
  );
}

// Keep the glass palette, highlights and three spatial rings of the original orbit bubbles.
function drawBubble(ctx, point, rings, project, palette) {
  const { x, y, radius, opacity } = point;
  const fill = ctx.createRadialGradient(x - radius * 0.32, y - radius * 0.38, 0, x, y, radius);
  fill.addColorStop(0, palette.glint);
  fill.addColorStop(0.23, palette.glass);
  fill.addColorStop(0.53, palette.shadow);
  fill.addColorStop(0.83, palette.glass);
  fill.addColorStop(1, palette.rim);
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, fullCircle);
  ctx.fillStyle = fill;
  ctx.globalAlpha = 0.86 * opacity;
  ctx.fill();
  ctx.strokeStyle = palette.outline;
  ctx.globalAlpha = 0.8 * opacity;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = palette.glint;
  ctx.globalAlpha = 0.25 * opacity;
  ctx.lineWidth = 0.8;
  for (const ring of rings) {
    ctx.beginPath();
    for (const [index, vertex] of ring.entries()) {
      const projected = project(vertex);
      if (index) ctx.lineTo(projected.x, projected.y);
      else ctx.moveTo(projected.x, projected.y);
    }
    ctx.stroke();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

if (typeof document !== 'undefined') {
  const t = (value) => window.HlasI18n?.t(value) ?? value;
  function create(parameters) {
    const element = document.createElement('div');
    element.className = 'workspace-knowledge';
    const graph = document.createElement('div');
    graph.className = 'workspace-graph';
    graph.tabIndex = 0;
    graph.setAttribute('aria-label', t('Knowledge map'));
    const canvas = document.createElement('canvas');
    graph.append(canvas);
    element.append(graph);
    let data = {},
      branch = parameters.branch,
      selected = parameters.item,
      yaw = 0,
      pitch = 0,
      pivot = origin,
      anchor = origin,
      zoom = 1,
      pan = { x: 0, y: 0 },
      visible = false,
      controller,
      drag,
      signature = '',
      lastRefreshError,
      timer,
      extent = 1,
      bounds = { x: 1, y: 1 },
      focusPending = !!(parameters.branch || parameters.item);
    let controls = new Map();
    function camera(width, height) {
      return {
        yaw,
        pitch,
        pivot,
        anchor,
        extent,
        scale: Math.min((width * 0.46) / bounds.x, (height * 0.46) / bounds.y) * zoom,
        center: { x: width / 2 + pan.x * width, y: height / 2 + pan.y * height },
      };
    }
    function draw() {
      if (!visible) return;
      const width = graph.clientWidth,
        height = graph.clientHeight;
      if (!width || !height) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const pixelsWide = Math.round(width * ratio),
        pixelsHigh = Math.round(height * ratio);
      if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
        canvas.width = pixelsWide;
        canvas.height = pixelsHigh;
      }
      const ctx = canvas.getContext('2d');
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const style = getComputedStyle(document.documentElement);
      const palette = Object.fromEntries(
        ['glint', 'glass', 'shadow', 'rim', 'outline'].map((key) => [
          key,
          style.getPropertyValue(`--orb-${key}`).trim(),
        ]),
      );
      const transform = camera(width, height);
      const project = (node) => projectNode(node, transform);
      const projected = [...controls.values()].map((entry) => ({
        entry,
        node: entry.node,
        point: project(entry.node),
      }));
      const positions = new Map(projected.map(({ node, point }) => [node.id, point]));
      projected.sort((a, b) => a.point.z - b.point.z);
      ctx.strokeStyle = style.getPropertyValue('--accent').trim();
      ctx.lineWidth = 1;
      for (const { node, point } of projected) {
        if (!node.parent) continue;
        const parent = positions.get(node.parent);
        const ends = linkEndpoints(parent, point);
        if (!ends) continue;
        ctx.globalAlpha = 0.42 * Math.min(parent.opacity, point.opacity);
        ctx.beginPath();
        ctx.moveTo(...ends[0]);
        ctx.lineTo(...ends[1]);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      for (const [index, { entry, point }] of projected.entries()) {
        const { button, node } = entry;
        const { x, y, radius, opacity } = point;
        const onScreen =
          x + radius > 0 && x - radius < width && y + radius > 0 && y - radius < height;
        button.style.left = `${x}px`;
        button.style.top = `${y}px`;
        button.style.width = button.style.height = `${radius * 2}px`;
        button.style.zIndex = String(node.id === selectedKey() ? projected.length + 1 : index + 1);
        button.style.setProperty('--orb-depth-opacity', opacity);
        button.tabIndex = onScreen ? 0 : -1;
        if (onScreen) {
          const rings = radius >= 5 ? (entry.rings ??= mesh(node)) : [];
          drawBubble(ctx, point, rings, project, palette);
        }
      }
    }
    function changeZoom(factor, target) {
      const nextZoom = clamp(zoom * factor, 0.25, 64);
      const width = graph.clientWidth;
      const height = graph.clientHeight;
      if (width && height && nextZoom !== zoom) {
        const transform = camera(width, height);
        const node = branch ? controls.get(selectedKey())?.node : undefined;
        target ??= node ? projectNode(node, transform) : { x: width / 2, y: height / 2 };
        const scaleChange = nextZoom / zoom - 1;
        pan.x += ((transform.center.x - target.x) * scaleChange) / width;
        pan.y += ((transform.center.y - target.y) * scaleChange) / height;
      }
      zoom = nextZoom;
      draw();
    }
    function reset() {
      yaw = pitch = 0;
      pivot = anchor = origin;
      zoom = 1;
      pan = { x: 0, y: 0 };
      setPivot(controls.get(selectedKey())?.node ?? origin);
      draw();
    }
    function selectedKey() {
      return selected ? `${branch}:${selected}` : branch || 'root';
    }
    function setPivot(node) {
      anchor = rotatePoint(node, { yaw, pitch, pivot, anchor });
      pivot = node;
    }
    function updateSelection() {
      for (const { node, button } of controls.values()) {
        const active = node.id === selectedKey();
        button.classList.toggle('workspace-bubble-selected', active);
        if (!node.item) button.setAttribute('aria-pressed', String(active));
      }
    }
    function select(node, button) {
      if (node.id === selectedKey()) {
        if (node.item) window.HlasKnowledge.openBubble(node.item.id, node.kind, button);
        else window.HlasKnowledge.open(node.kind ?? 'map', undefined, button);
        return;
      }
      branch = node.kind;
      selected = node.item?.id;
      setPivot(node);
      updateSelection();
      draw();
    }
    function render() {
      if (!visible) return;
      const nodes = knowledgeNodes(data);
      extent = nodes.reduce(
        (largest, node) => Math.max(largest, Math.hypot(node.x, node.y, node.z) + node.radius),
        1,
      );
      bounds = { x: 1, y: 1 };
      const defaultCamera = { yaw: 0, pitch: 0, extent, scale: 1, center: { x: 0, y: 0 } };
      for (const node of nodes) {
        const point = projectNode(node, defaultCamera);
        bounds.x = Math.max(bounds.x, Math.abs(point.x) + point.radius);
        bounds.y = Math.max(bounds.y, Math.abs(point.y) + point.radius);
      }
      const next = new Map();
      for (const node of nodes) {
        const label = node.item && !node.item.system ? node.label : t(node.label);
        const existing = controls.get(node.id);
        const button =
          existing?.button ??
          document.getElementById('knowledgeOrbTemplate').content.firstElementChild.cloneNode(true);
        button.firstElementChild.className = `ph-light ph-${icons[node.kind ?? 'root']}`;
        button.lastElementChild.textContent =
          node.count === undefined ? label : `${label} (${node.count})`;
        button.title = button.lastElementChild.textContent;
        button.setAttribute('aria-label', label);
        button.classList.toggle('workspace-bubble-root', node.id === 'root');
        button.setAttribute('aria-haspopup', 'dialog');
        button.setAttribute(
          'aria-controls',
          node.item ? 'knowledgeBubbleDialog' : 'knowledgeDialog',
        );
        if (!existing) button.setAttribute('aria-expanded', 'false');
        button.onclick = () => select(node, button);
        if (!existing) graph.append(button);
        next.set(node.id, { node, button });
      }
      for (const [id, { button }] of controls) if (!next.has(id)) button.remove();
      controls = next;
      setPivot(controls.get(selectedKey())?.node ?? origin);
      updateSelection();
      draw();
    }
    function focusItem() {
      if (!focusPending || !signature) return;
      focusPending = false;
      const key = selectedKey();
      const target = controls.get(key);
      if (!target && selected) selected = undefined;
      reset();
      updateSelection();
      target?.button.focus({ preventScroll: true });
    }
    async function refresh() {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const response = await fetch('/api/chat/knowledge?map=1', {
          headers: { 'X-Local-Token': window.HlasSettings.csrf },
          signal: request.signal,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        if (controller !== request || !visible) return;
        const next = JSON.stringify(result.branches);
        data = result.branches;
        lastRefreshError = undefined;
        if (next !== signature) {
          signature = next;
          if (selected && !data[branch]?.some((item) => item.id === selected)) selected = undefined;
          render();
        }
        focusItem();
      } catch (error) {
        if (error.name !== 'AbortError' && controller === request && visible) throw error;
      }
    }
    function refreshVisible() {
      void refresh().catch((error) => {
        if (lastRefreshError === error.message) return;
        lastRefreshError = error.message;
        window.HlasSettings.notify(error.message, true);
      });
    }
    const observer = new ResizeObserver(draw);
    const themeObserver = new MutationObserver(draw);
    graph.addEventListener('pointerdown', (event) => {
      if (event.target.closest('button') || ![0, 2].includes(event.button)) return;
      graph.setPointerCapture(event.pointerId);
      graph.focus({ preventScroll: true });
      drag = { x: event.clientX, y: event.clientY, pan: event.button === 2 };
    });
    graph.addEventListener('pointermove', (event) => {
      if (!drag) return;
      const dx = event.clientX - drag.x,
        dy = event.clientY - drag.y;
      if (drag.pan) {
        pan.x += dx / graph.clientWidth;
        pan.y += dy / graph.clientHeight;
      } else {
        yaw += dx * 0.01;
        pitch += dy * 0.01;
      }
      drag.x = event.clientX;
      drag.y = event.clientY;
      draw();
    });
    graph.addEventListener('lostpointercapture', () => {
      drag = undefined;
    });
    graph.addEventListener('contextmenu', (event) => event.preventDefault());
    graph.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1);
        const rect = graph.getBoundingClientRect();
        changeZoom(Math.exp(-delta * 0.001), {
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
        });
      },
      { passive: false },
    );
    graph.addEventListener('keydown', (event) => {
      if (event.key === '+' || event.key === '-') {
        event.preventDefault();
        changeZoom(event.key === '+' ? 1.25 : 0.8);
        return;
      }
      if (event.target !== graph) return;
      if (event.key === 'ArrowLeft') yaw -= 0.1;
      else if (event.key === 'ArrowRight') yaw += 0.1;
      else if (event.key === 'ArrowUp') pitch -= 0.1;
      else if (event.key === 'ArrowDown') pitch += 0.1;
      else if (event.key === 'Home') reset();
      else return;
      event.preventDefault();
      draw();
    });
    const events = ['hlas:knowledge-changed', 'hlas:topics-changed', 'focus'];
    function hide() {
      visible = false;
      controller?.abort();
      observer.disconnect();
      themeObserver.disconnect();
      clearInterval(timer);
      for (const event of events) window.removeEventListener(event, refreshVisible);
    }
    return {
      element,
      resetView: reset,
      update(params) {
        if (Object.hasOwn(params, 'branch') || params.item) {
          branch = params.branch;
          selected = params.item;
          focusPending = true;
        }
      },
      async show() {
        visible = true;
        observer.observe(graph);
        themeObserver.observe(document.documentElement, {
          attributeFilter: ['data-color', 'data-theme'],
        });
        for (const event of events) window.addEventListener(event, refreshVisible);
        clearInterval(timer);
        timer = setInterval(refreshVisible, 15000);
        render();
        focusItem();
        await refresh();
      },
      context() {
        return { branch: branch || '', item: selected || '' };
      },
      control(action) {
        if (action === 'zoom-in') changeZoom(1.25);
        else if (action === 'zoom-out') changeZoom(0.8);
        else return false;
        return true;
      },
      hide,
      dispose: hide,
    };
  }
  window.HlasWorkspace.register('knowledge', { label: 'Knowledge map', create });
  for (const [event, branch] of Object.entries({
    'visual-knowledge': undefined,
    'visual-topics': 'topic',
    'visual-memory': 'memory',
    'visual-projects': 'project',
  })) {
    window.HlasReactions.registerOperation(event, (ticket) =>
      window.HlasWorkspace.open('knowledge', {
        branch: ticket.knowledgeKind || branch,
        item: ticket.knowledgeId,
      }),
    );
  }
  window.HlasReactions.registerOperation('visual-close', () => {
    if (!window.HlasWorkspace.commandAvailable('visual-close')) return false;
    return window.HlasWorkspace.close();
  });
  for (const action of ['zoom-in', 'zoom-out'])
    window.HlasReactions.registerOperation(`visual-${action}`, () =>
      window.HlasWorkspace.control(action),
    );
  window.addEventListener('hlas:text-command', (event) => {
    if (event.defaultPrevented) return;
    const definition = window.HlasReactions.match(event.detail.text, {
      peek: !!event.detail.probe,
    });
    if (!definition?.event.startsWith('visual-')) return;
    event.preventDefault();
    event.detail.status = window.HlasReactions.label(definition);
    if (!event.detail.probe) window.HlasReactions.request(definition.event, { definition });
  });
}
