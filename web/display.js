(() => {
  'use strict';
  const el = (id) => document.getElementById(id),
    settings = window.HlasSettings;
  function nameOrder() {
    const locale = document.documentElement.lang || 'en';
    const options = { sensitivity: 'base', numeric: true };
    return window.HlasNameOrder?.(locale, options) ?? new Intl.Collator(locale, options).compare;
  }
  let items = [],
    frames = [],
    busy = false;
  const stage = el('avatarStage'),
    workspace = el('visualWorkspace'),
    frameLayer = document
      .getElementById('displayAvatarPictureFrameTemplate')
      .content.firstElementChild.cloneNode(true);
  stage.append(frameLayer);
  const favicon = el('appFavicon');
  function updateFavicon() {
    const mode = stage.dataset.avatarRenderer === 'jarvis' ? 'jarvis' : 'avatar';
    const href = `/assets/favicon/favicon-${mode}.ico`;
    if (favicon.getAttribute('href') !== href) favicon.href = href;
    window.MikaDesktop?.setIcon(mode);
  }
  new MutationObserver(updateFavicon).observe(stage, {
    attributeFilter: ['data-avatar-renderer'],
  });
  updateFavicon();

  let renderedFrame = null;
  function layoutFrame() {
    if (frameLayer.hidden || !renderedFrame) return;
    const surface = frameLayer.parentElement;
    // Expand only the decorative layer into the page padding, keeping the avatar view fixed.
    const main = surface.closest('main'),
      padding = main ? getComputedStyle(main) : null;
    const topPadding = parseFloat(padding?.paddingTop) || 0,
      bottomPadding = parseFloat(padding?.paddingBottom) || 0;
    const leftPadding = parseFloat(padding?.paddingLeft) || 0,
      rightPadding = parseFloat(padding?.paddingRight) || 0;
    frameLayer.style.inset = `${-topPadding}px ${-rightPadding}px ${-bottomPadding}px ${-leftPadding}px`;
    const width = surface.clientWidth + leftPadding + rightPadding,
      height = surface.clientHeight + topPadding + bottomPadding;
    const size = Math.min(renderedFrame.cornerSize, width / 2, height / 2);
    const scale = size / renderedFrame.sourceUnit;
    const tileWidth = renderedFrame.sideSize[0] * scale;
    const overlap = Math.min(tileWidth, size);
    const start = size - overlap;
    const horizontalLength = width - 2 * start;
    const verticalLength = height - 2 * start;
    const centerWidth = (renderedFrame.centerSize?.[0] ?? 0) * scale;
    const centerHeight = (renderedFrame.centerSize?.[1] ?? 0) * scale;
    const corners = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
    const edges = [
      ['top', start, 0, horizontalLength, 0],
      ['right', width, start, verticalLength, 90],
      ['bottom', width - start, height, horizontalLength, 180],
      ['left', 0, height - start, verticalLength, 270],
    ];
    for (const [name, x, y, length, angle] of edges) {
      const node = frameLayer.querySelector(`[data-frame-edge="${name}"]`);
      Object.assign(node.style, {
        left: x + 'px',
        top: y + 'px',
        width: length + 'px',
        height: size + 'px',
        transform: `rotate(${angle}deg)`,
        backgroundSize: `${tileWidth}px ${renderedFrame.sideSize[1] * scale}px`,
        // Keep the original repeat alignment even when the overlap is shorter than one tile.
        backgroundPosition: `${overlap - tileWidth}px 0`,
      });
      const center = frameLayer.querySelector(`[data-frame-center="${name}"]`);
      center.hidden = !renderedFrame.center || centerWidth > length - 2 * overlap;
      if (!center.hidden) {
        Object.assign(center.style, {
          left: x + 'px',
          top: y + 'px',
          width: centerWidth + 'px',
          height: centerHeight + 'px',
          transform: `rotate(${angle}deg) translateX(${(length - centerWidth) / 2}px)`,
        });
      }
    }
    for (const [index, name] of corners.entries()) {
      const node = frameLayer.querySelector('[data-frame-corner="' + name + '"]');
      Object.assign(node.style, {
        width: size + 'px',
        height: size + 'px',
        left: (index === 1 || index === 2 ? width - size : 0) + 'px',
        top: (index >= 2 ? height - size : 0) + 'px',
        transform: `rotate(${index * 90}deg)`,
      });
    }
  }
  function applyFrame(mode) {
    const selected = el('avatarPictureFrame').value;
    const frame = frames.find((item) => item.id === selected);
    frameLayer.hidden = mode !== 'image' || !frame;
    for (const surface of [stage, workspace]) {
      surface.dataset.frameVisible = String(
        surface === frameLayer.parentElement && !frameLayer.hidden,
      );
    }
    if (frameLayer.hidden) return;
    if (renderedFrame !== frame) {
      renderedFrame = frame;
      for (const part of frameLayer.querySelectorAll('[data-frame-edge], [data-frame-corner]'))
        part.style.backgroundImage = `url("${part.hasAttribute('data-frame-edge') ? frame.side : frame.corner}")`;
      for (const part of frameLayer.querySelectorAll('[data-frame-center]'))
        part.style.backgroundImage = frame.center ? `url("${frame.center}")` : '';
    }
    layoutFrame();
  }
  if (window.ResizeObserver) {
    const observer = new ResizeObserver(layoutFrame);
    observer.observe(stage);
    observer.observe(workspace);
  }
  window.addEventListener('resize', layoutFrame);
  async function refreshFrames() {
    const catalog = await request('/assets/frames/catalog.json');
    const asset = (value) =>
      typeof value === 'string' && /^\/assets\/frames\/[a-zA-Z0-9_/-]+\.png$/.test(value);
    const dimensions = (value) =>
      Array.isArray(value) &&
      value.length === 2 &&
      value.every((size) => Number.isFinite(size) && size > 0);
    if (
      !Array.isArray(catalog.frames) ||
      catalog.frames.some(
        (frame) =>
          !frame ||
          typeof frame.id !== 'string' ||
          !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(frame.id) ||
          typeof frame.name !== 'string' ||
          !asset(frame.corner) ||
          !asset(frame.side) ||
          !Number.isFinite(frame.cornerSize) ||
          frame.cornerSize <= 0 ||
          !Number.isFinite(frame.sourceUnit) ||
          frame.sourceUnit <= 0 ||
          !dimensions(frame.sideSize) ||
          ((frame.center !== undefined || frame.centerSize !== undefined) &&
            (!asset(frame.center) || !dimensions(frame.centerSize))),
      ) ||
      new Set(catalog.frames.map((frame) => frame.id)).size !== catalog.frames.length
    )
      throw new Error('Invalid picture frame catalog.');
    const compare = nameOrder();
    frames = [...catalog.frames].sort((a, b) => compare(a.name, b.name));
    const empty = document.createElement('option');
    empty.value = '';
    empty.textContent = 'No frame';
    el('avatarPictureFrame').replaceChildren(
      empty,
      ...frames.map((frame) => {
        const option = document.createElement('option');
        option.value = frame.id;
        option.textContent = frame.name;
        option.setAttribute('data-i18n-ignore', '');
        return option;
      }),
    );
    settings.restoreSelect('avatarPictureFrame');
    apply();
  }
  function apply() {
    const mode = el('avatarDisplayMode').value;
    document.body.classList.toggle('display-fullscreen', mode === 'fullscreen');
    const background =
        mode === 'application' ? 'gradient' : mode === 'fullscreen' ? 'transparent' : mode,
      border = mode === 'application' ? 'application' : mode === 'image' ? 'picture' : 'none';
    const identifier = el('avatarBackgroundImage').value;
    for (const surface of [stage, workspace]) {
      surface.dataset.background = background;
      surface.dataset.border = border;
      surface.style.backgroundImage =
        background === 'image' && identifier
          ? `url("/api/display/image?id=${encodeURIComponent(identifier)}")`
          : '';
    }
    el('displayPictureFields').hidden = mode !== 'image';
    el('displayImageFields').hidden = background !== 'image';
    el('displayFrameFields').hidden = mode !== 'image';
    el('displayImageDelete').disabled =
      busy || !identifier || !!items.find((item) => item.id === identifier)?.builtin;
    applyFrame(mode);
  }
  async function request(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      headers: { 'X-Local-Token': settings.csrf, ...options.headers },
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not save background images.');
    return data;
  }
  function select(value) {
    const node = el('avatarBackgroundImage');
    node.value = value;
    node.dispatchEvent(new Event('change', { bubbles: true }));
    apply();
  }
  async function refresh() {
    const catalog = await request('/api/display/images');
    const compare = nameOrder();
    items = [...catalog.items].sort(
      (a, b) => Number(!!b.builtin) - Number(!!a.builtin) || compare(a.name, b.name),
    );
    const node = el('avatarBackgroundImage');
    const empty = document.createElement('option');
    empty.value = '';
    empty.textContent = 'No image selected';
    node.replaceChildren(
      empty,
      ...items.map((item) => {
        const option = document.createElement('option');
        option.value = item.id;
        option.textContent = item.name;
        option.setAttribute('data-i18n-ignore', '');
        return option;
      }),
    );
    settings.restoreSelect('avatarBackgroundImage');
    apply();
    if (
      settings.get('avatarBackgroundImage') &&
      !items.some((item) => item.id === settings.get('avatarBackgroundImage'))
    )
      el('displayImageStatus').textContent =
        'The selected background image is unavailable. Choose another image.';
  }
  async function operation(callback) {
    busy = true;
    el('displayImageUpload').disabled = true;
    apply();
    try {
      await callback();
      el('displayImageStatus').textContent = 'Background images saved.';
    } catch (error) {
      settings.notify(error.message, true);
    } finally {
      busy = false;
      el('displayImageUpload').disabled = false;
      el('displayImageUpload').value = '';
      apply();
    }
  }
  el('displayImageUpload').addEventListener('change', () => {
    const files = Array.from(el('displayImageUpload').files || []);
    if (!files.length || busy) return;
    operation(async () => {
      for (const file of files) {
        if (!file.size || file.size > 20 * 1024 * 1024)
          throw new Error('Images must not exceed 20 MiB.');
        const bitmap = await createImageBitmap(file);
        bitmap.close();
        const result = await request('/api/display/upload?name=' + encodeURIComponent(file.name), {
          method: 'POST',
          body: file,
        });
        await refresh();
        select(result.id);
        await settings.flush();
      }
    });
  });
  el('displayImageDelete').addEventListener('click', () => {
    if (busy) return;
    const identifier = el('avatarBackgroundImage').value;
    if (!identifier) return;
    operation(async () => {
      await settings.flush();
      await request('/api/display/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: identifier }),
      });
      select('');
      await settings.flush();
      await refresh();
    });
  });
  window.addEventListener('hlas:display-settings', apply);
  window.addEventListener('hlas:workspace-layout', ({ detail }) => {
    const surface = detail.active ? workspace : stage;
    if (frameLayer.parentElement !== surface) surface.append(frameLayer);
    applyFrame(el('avatarDisplayMode').value);
  });
  apply();
  settings.ready
    .then(refresh)
    .then(() => {
      el('displayImageUpload').disabled = false;
    })
    .catch((error) => settings.notify(error.message, true));
  settings.ready.then(refreshFrames).catch((error) => settings.notify(error.message, true));
})();
