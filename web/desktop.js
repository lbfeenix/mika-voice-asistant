(() => {
  'use strict';
  const bridge = window.MikaDesktop;
  if (!bridge) return;

  const bar = document
    .getElementById('desktopToolbarTemplate')
    .content.firstElementChild.cloneNode(true);
  document.body.append(bar);
  for (const edge of ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']) {
    const handle = document
      .getElementById('desktopResizeHandleTemplate')
      .content.firstElementChild.cloneNode(true);
    handle.dataset.edge = edge;
    handle.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      handle.setPointerCapture(event.pointerId);
      bridge.hit(true);
      bridge.resize(edge);
    });
    handle.addEventListener('lostpointercapture', () => bridge.resize(null));
    document.body.append(handle);
  }
  document.documentElement.dataset.desktop = 'window';

  let current = { mode: 'window' };
  let pressed = false;
  window.HlasDesktop = {
    companion: false,
    clickThrough: true,
    showWindow: () => command('window'),
    showCompanion: () => command('companion'),
  };
  const el = (id) => document.getElementById(id);
  function apply(state) {
    if (!state) return;
    const modeChanged = current.mode !== state.mode;
    const interactionChanged = current.clickThrough !== state.clickThrough;
    current = state;
    const companion = state.mode === 'companion';
    window.HlasDesktop.companion = companion;
    window.HlasDesktop.clickThrough = state.clickThrough;
    document.documentElement.dataset.desktop = state.mode;
    document.documentElement.classList.toggle('desktop-maximized', state.maximized);
    const maximize = el('desktopMaximize');
    maximize.title = state.maximized ? 'Restore window' : 'Maximize';
    maximize.setAttribute('aria-label', maximize.title);
    const icon = maximize.querySelector('.ph-light');
    icon.classList.toggle('ph-copy-simple', state.maximized);
    icon.classList.toggle('ph-square', !state.maximized);
    const modeLabel = companion ? 'Open main window' : 'Desktop companion';
    const modeButton = el('desktopMode');
    modeButton.title = modeLabel;
    modeButton.setAttribute('aria-label', modeLabel);
    el('desktopTop').hidden = !companion;
    el('desktopClicks').hidden = !companion;
    el('desktopTop').setAttribute('aria-pressed', String(state.alwaysOnTop));
    el('desktopClicks').setAttribute('aria-pressed', String(state.clickThrough));
    el('desktopTop').title = state.alwaysOnTop ? 'Always on top: on' : 'Always on top: off';
    el('desktopClicks').title = state.clickThrough
      ? 'Pass clicks outside the character: on'
      : 'Pass clicks outside the character: off';
    const settings = el('conversationSettings');
    if (companion && settings?.open) settings.close();
    bridge.hit(true);
    if (modeChanged || interactionChanged)
      window.dispatchEvent(new CustomEvent('hlas:desktop-mode', { detail: state }));
    window.dispatchEvent(new Event('resize'));
  }
  async function command(action) {
    apply(await bridge.command(action));
  }
  function send(action) {
    command(action).catch((error) => window.HlasSettings?.notify(error.message, true));
  }
  el('desktopMode').onclick = () => send(current.mode === 'companion' ? 'window' : 'companion');
  el('desktopTop').onclick = () => send('top');
  el('desktopClicks').onclick = () => send('click-through');
  el('desktopMaximize').onclick = () => send('maximize');
  el('desktopMinimize').onclick = () => send('minimize');
  el('desktopQuit').onclick = () => send('quit');

  // Native cursor polling also detects an animated limb moving under a stationary pointer.
  function pointer(x, y) {
    if (!window.HlasDesktop.companion || !current.clickThrough) return;
    const target = document.elementFromPoint(x, y);
    const control = !!target?.closest(
      '.desktop-toolbar, .desktop-resize-edge, #knowledgeDialog, button, [role="img"]:not(#jarvisAssistant):not(#jarvisAvatar)',
    );
    const avatar = !!window.HlasAvatarDesktopHit?.(x, y);
    bridge.hit(pressed || control || avatar);
  }
  bridge.onPointer(({ x, y }) => pointer(x, y));
  window.addEventListener('pointermove', (event) => pointer(event.clientX, event.clientY));
  window.addEventListener('pointerdown', () => {
    pressed = true;
    bridge.hit(true);
  });
  const release = () => {
    pressed = false;
    bridge.resize(null);
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  window.addEventListener('blur', release);
  bridge.onState(apply);
  bridge.state().then(apply);
})();
