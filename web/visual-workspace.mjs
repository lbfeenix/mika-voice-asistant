export class Workspace {
  active;
  open(type, parameters = {}) {
    if (this.active?.type === type) {
      Object.assign(this.active.parameters, parameters);
    } else {
      this.close();
      this.active = { type, parameters: { ...parameters } };
    }
    return this.active;
  }
  close() {
    this.active?.renderer?.dispose?.();
    this.active = undefined;
    return this.active;
  }
}

export function clampPosition(x, y) {
  return { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) };
}

if (typeof document !== 'undefined') {
  const el = (id) => document.getElementById(id);
  const panel = el('visualWorkspace');
  const toolbar = el('workspaceToolbar');
  const resetView = el('workspaceResetView');
  const settingsButton = el('workspaceSettings');
  const settingsDialog = el('workspaceSettingsDialog');
  const settingsContent = el('workspaceSettingsContent');
  const content = el('workspaceContent');
  const header = document.querySelector('.companion-header');
  const stage = el('avatarStage');
  const handle = el('workspaceAvatarHandle');
  const settings = window.HlasSettings;
  const toggles = document.querySelectorAll('[data-workspace-toggle]');
  const workspace = new Workspace();
  const renderers = new Map();
  let position = settings.get('workspaceAvatarPosition');
  let previous;
  let restoreDesktop = false;
  let drag;
  let suspended = false;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const shouldSuspend = (active) =>
    !!window.HlasResources?.active ||
    (document.hidden && !renderers.get(active.type).keepAliveWhenHidden);
  const fullBody = () => {
    const travel = Math.max(1, window.innerHeight - stage.offsetHeight);
    return position.y <= (travel - 5) / travel;
  };
  function camera(active) {
    window.dispatchEvent(
      new CustomEvent('hlas:workspace-layout', { detail: { active, fullBody: fullBody() } }),
    );
  }
  function animate(from) {
    if (reduced.matches || document.hidden || !stage.animate) return;
    const to = stage.getBoundingClientRect();
    if (!from.width || !from.height || !to.width || !to.height) return;
    stage.getAnimations?.().forEach((animation) => animation.cancel());
    stage.animate(
      [
        {
          transformOrigin: 'top left',
          transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`,
        },
        { transformOrigin: 'top left', transform: 'none' },
      ],
      { duration: 250, easing: 'ease-out' },
    );
  }

  function place() {
    stage.style.setProperty('--workspace-x', position.x);
    stage.style.setProperty('--workspace-y', position.y);
  }
  function clearHeader() {
    if (panel.hidden || !document.body.classList.contains('display-fullscreen')) return;
    const clearance = Math.max(
      12,
      header.getBoundingClientRect().bottom - panel.getBoundingClientRect().top + 12,
    );
    panel.style.setProperty('--workspace-header-clearance', `${clearance}px`);
  }
  function save() {
    settings
      .saveWorkspaceAvatarPosition(position)
      .catch((error) => settings.notify(error.message, true));
  }
  function show() {
    const active = workspace.active;
    if (previous !== active && settingsDialog.open) settingsDialog.close();
    for (const button of toggles) {
      button.setAttribute('aria-pressed', String(button.dataset.workspaceToggle === active?.type));
    }
    if (!active) {
      const from = stage.getBoundingClientRect();
      camera(false);
      panel.hidden = handle.hidden = true;
      document.body.classList.remove('workspace-open');
      stage.classList.remove('workspace-avatar');
      stage.closest('.avatar-panel').classList.remove('workspace-active');
      animate(from);
      toolbar.replaceChildren();
      resetView.hidden = true;
      settingsButton.hidden = true;
      settingsContent.replaceChildren();
      content.replaceChildren();
      previous = null;
      if (restoreDesktop)
        window.HlasDesktop?.showCompanion().catch((error) => settings.notify(error.message, true));
      restoreDesktop = false;
      return;
    }
    const from = previous ? null : stage.getBoundingClientRect();
    panel.hidden = handle.hidden = false;
    document.body.classList.add('workspace-open');
    stage.classList.add('workspace-avatar');
    stage.closest('.avatar-panel').classList.add('workspace-active');
    place();
    if (!previous) camera(true);
    clearHeader();
    if (from) animate(from);
    const definition = renderers.get(active.type);
    panel.setAttribute('aria-label', window.HlasI18n?.t(definition.label) ?? definition.label);
    if (!active.renderer) active.renderer = definition.create(active.parameters);
    if (previous !== active) {
      toolbar.replaceChildren();
      if (active.renderer.toolbar) toolbar.append(active.renderer.toolbar);
      resetView.hidden = !active.renderer.resetView;
      settingsButton.hidden = !active.renderer.settingsPanel;
      settingsButton.setAttribute('aria-expanded', String(settingsDialog.open));
      settingsContent.replaceChildren();
      if (active.renderer.settingsPanel) settingsContent.append(active.renderer.settingsPanel);
      content.replaceChildren(active.renderer.element);
    }
    previous = active;
    suspended = shouldSuspend(active);
    if (!suspended) return active.renderer.show?.();
  }
  window.HlasWorkspace = {
    register(type, definition) {
      renderers.set(type, definition);
    },
    async open(type, parameters = {}) {
      if (!renderers.has(type)) throw new Error('Visualization is unavailable.');
      if (!workspace.active && window.HlasDesktop?.companion) {
        await window.HlasDesktop.showWindow();
        restoreDesktop = true;
      }
      const sameType = workspace.active?.type === type;
      workspace.open(type, parameters);
      if (sameType) workspace.active.renderer?.update?.(parameters);
      return show();
    },
    close() {
      if (!workspace.active) return;
      workspace.close();
      return show();
    },
    control(action) {
      return workspace.active?.renderer?.control?.(action);
    },
    commandAvailable(event) {
      if (['visual-close', 'visual-zoom-in', 'visual-zoom-out'].includes(event))
        return workspace.active?.type !== 'astronomy';
      return true;
    },
    context() {
      const active = workspace.active;
      return active ? { type: active.type, ...active.renderer?.context?.() } : null;
    },
    get active() {
      return workspace.active;
    },
    get fullBody() {
      return fullBody();
    },
  };
  for (const button of toggles) {
    button.onclick = () => {
      const type = button.dataset.workspaceToggle;
      if (workspace.active?.type === type) window.HlasWorkspace.close();
      else window.HlasWorkspace.open(type).catch((error) => settings.notify(error.message, true));
    };
  }
  el('workspaceClose').onclick = () => window.HlasWorkspace.close();
  resetView.onclick = () => workspace.active?.renderer?.resetView?.();
  settingsButton.onclick = () => {
    const active = workspace.active;
    if (!active?.renderer?.settingsPanel) return;
    if (window.HlasDialogs.closeFrom(settingsDialog, settingsButton)) return;
    el('workspaceSettingsHeading').textContent =
      window.HlasI18n?.t(renderers.get(active.type).label) ?? renderers.get(active.type).label;
    window.HlasDialogs.show(settingsDialog, settingsButton);
  };
  el('closeWorkspaceSettings').onclick = () => settingsDialog.close();
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    handle.setPointerCapture(event.pointerId);
    const rect = stage.getBoundingClientRect();
    drag = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    stage.classList.add('workspace-dragging');
  });
  handle.addEventListener('pointermove', (event) => {
    if (!drag) return;
    position = clampPosition(
      (event.clientX - drag.x) / Math.max(1, window.innerWidth - stage.offsetWidth),
      (event.clientY - drag.y) / Math.max(1, window.innerHeight - stage.offsetHeight),
    );
    place();
  });
  handle.addEventListener('lostpointercapture', () => {
    if (!drag) return;
    drag = null;
    stage.classList.remove('workspace-dragging');
    camera(true);
    save();
  });
  window.addEventListener('resize', () => {
    if (workspace.active) {
      place();
      camera(true);
      clearHeader();
    }
  });
  window.addEventListener('hlas:display-settings', clearHeader);
  window.addEventListener('hlas:side-panels', clearHeader);
  const headerObserver = new ResizeObserver(clearHeader);
  headerObserver.observe(header);
  function updateVisibility() {
    const active = workspace.active;
    if (!active) return;
    const next = shouldSuspend(active);
    if (next === suspended) return;
    suspended = next;
    if (suspended) {
      if (settingsDialog.open) settingsDialog.close();
      active.renderer?.hide?.();
    } else
      Promise.resolve(active.renderer?.show?.()).catch((error) =>
        settings.notify(error.message, true),
      );
  }
  document.addEventListener('visibilitychange', updateVisibility);
  window.addEventListener('hlas:resource-state', updateVisibility);
  window.addEventListener('hlas:desktop-mode', () => {
    if (!window.HlasDesktop?.companion || !workspace.active) return;
    restoreDesktop = false;
    workspace.close();
    show();
  });
}
