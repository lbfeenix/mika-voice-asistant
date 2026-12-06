(() => {
  'use strict';
  const cloneTemplate = (id) =>
    document.getElementById(id).content.firstElementChild.cloneNode(true);

  const el = (id) => document.getElementById(id),
    panel = el('componentPanel'),
    t = (text) => window.HlasI18n?.t(text) || text;
  let state,
    timer,
    disposed = false,
    revision = 0,
    requesting = false,
    signature = '',
    localError = '';
  const visible = () => panel.open && (!panel.closest('dialog') || panel.closest('dialog').open);
  const busy = () => ['queued', 'running'].includes(state?.operation.phase);
  const pending = () => busy() || requesting;
  const confirmRemoval = (message) => window.confirm(t(message));
  function size(bytes) {
    if (!Number.isFinite(bytes)) return t('Measuring…');
    return (
      (bytes / 1024 ** 3).toLocaleString(window.HlasSettings.get('uiLanguage'), {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }) + ' GiB'
    );
  }
  function setNote(note, text) {
    if (text) note.textContent = t(text);
    else note.remove();
  }
  function render(force = false) {
    if (!state) {
      el('componentStatus').textContent = t(localError || 'Loading components…');
      return;
    }
    const next = JSON.stringify([state.components, busy(), requesting]);
    if (force || signature !== next) {
      signature = next;
      const cards = state.components.map((item) => {
        const card = cloneTemplate('componentCardTemplate');
        const part = (key) => card.querySelector('[data-component-part="' + key + '"]');
        const name = part('name');
        const description = part('description');
        const status = part('status');
        name.textContent = t(item.name);
        description.textContent = t(item.description);
        status.textContent =
          t(item.runtimeReady ? 'Runtime installed' : 'Runtime not installed') +
          ' · ' +
          t(item.modelReady ? 'Models available' : 'Models not downloaded');
        const cosyvoice = item.id === 'cosyvoice';
        setNote(
          part('unused'),
          cosyvoice && 'Mika no longer needs CosyVoice. It is kept for possible future use.',
        );
        setNote(
          part('disabled'),
          item.enabled === false && 'Component is disabled until it is installed again.',
        );
        setNote(
          part('legacy'),
          item.legacyAvailable &&
            'Existing STT in the main environment is still available. It is not removed here.',
        );
        setNote(
          part('disk'),
          state.freeBytes < item.requiredFreeBytes &&
            'Not enough free disk space for this component.',
        );
        setNote(part('reason'), !item.manageable && item.reason);
        setNote(part('measurement'), item.measurementError);
        for (const [key, value] of Object.entries({
          download: item.downloadEstimateBytes,
          installed: item.installedEstimateBytes,
          required: item.requiredFreeBytes,
          environment: item.sizes.runtime.allocatedBytes,
          models: item.sizes.models.allocatedBytes,
          helpers: item.sizes.helpers?.allocatedBytes,
          cache: item.sizes.installerCache?.allocatedBytes,
        }))
          part(key).textContent = size(value);
        if (!cosyvoice) part('storage').remove();
        const controls = [
          [
            'install',
            item.present ? 'Reinstall' : 'Install',
            !item.manageable || state.freeBytes < item.requiredFreeBytes,
          ],
          ['uninstall', 'Uninstall', !item.manageable || !item.present],
          [
            'remove-models',
            'Remove models',
            !item.modelsRemovable || !(item.modelReady || item.sizes.models.fileBytes > 0),
          ],
        ];
        if (cosyvoice)
          controls.push([
            'clear-cache',
            'Clear cache',
            !(item.sizes.installerCache?.fileBytes > 0),
          ]);
        for (const [action, label, unavailable] of controls) {
          const button = part(action);
          button.textContent = t(label);
          button.disabled = pending() || unavailable;
          button.addEventListener('click', () => {
            if (
              action === 'remove-models' &&
              !confirmRemoval('Remove the downloaded models for this component and disable it?')
            )
              return;
            change(item.id, action);
          });
        }
        if (!cosyvoice) part('clear-cache').remove();
        return card;
      });
      el('componentItems').replaceChildren(...cards);
    }
    el('refreshComponents').disabled = requesting || state.measuring;
    el('componentFreeSpace').textContent = t('Available disk space') + ': ' + size(state.freeBytes);
    el('componentSharedCache').textContent =
      t('Shared installer cache (pip)') + ': ' + size(state.sharedInstallerCache?.allocatedBytes);
    el('componentSharedCacheClean').disabled =
      pending() || !(state.sharedInstallerCache?.fileBytes > 0);
    el('componentPiperModels').textContent =
      t('Piper models') + ': ' + size(state.piperModels?.allocatedBytes);
    el('componentPiperClean').disabled = pending() || !(state.piperModels?.fileBytes > 0);
    const operation = state.operation;
    el('componentStatus').textContent = t(
      localError || operation.message || 'Choose an optional component.',
    );
    el('componentProgress').hidden = !busy();
    if (operation.total > 0) {
      el('componentProgress').max = operation.total;
      el('componentProgress').value = operation.received;
    } else el('componentProgress').removeAttribute('value');
    el('componentLogDetails').hidden = !operation.log;
    el('componentLog').textContent = operation.log || '';
  }
  async function poll(refresh = false) {
    clearTimeout(timer);
    if (disposed || !visible()) return;
    const current = ++revision;
    try {
      const response = await fetch('/api/components' + (refresh ? '?refresh=1' : ''));
      const result = await response.json();
      if (current !== revision || disposed) return;
      if (!response.ok) throw new Error(result.error);
      const finished = busy() && !['queued', 'running'].includes(result.operation.phase);
      state = result;
      localError = '';
      render();
      if (finished && result.operation.action !== 'clear-cache') window.HlasSpeech?.reloadVoices();
    } catch (error) {
      if (current !== revision || disposed) return;
      localError = error.message;
      render();
    } finally {
      if (current === revision && !disposed && visible())
        timer = setTimeout(poll, busy() || state?.measuring ? 1500 : 10000);
    }
  }
  async function change(component, action) {
    if (requesting || busy()) return;
    revision++;
    clearTimeout(timer);
    requesting = true;
    localError = '';
    render();
    try {
      await window.HlasSettings.beforeSend();
      const response = await fetch('/api/components', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Local-Token': window.HlasSettings.csrf },
        body: JSON.stringify({ component, action }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      state = result;
      if (action !== 'clear-cache' && !['queued', 'running'].includes(result.operation.phase))
        window.HlasSpeech?.reloadVoices();
    } catch (error) {
      localError = error.message;
    } finally {
      requesting = false;
      render();
      if (!localError) poll();
    }
  }
  panel.addEventListener('toggle', () => {
    if (visible()) poll();
    else clearTimeout(timer);
  });
  el('refreshComponents').addEventListener('click', () => poll(true));
  el('componentSharedCacheClean').addEventListener('click', () => change('shared', 'clear-cache'));
  el('componentPiperClean').addEventListener('click', () => {
    if (
      confirmRemoval(
        'Remove the downloaded Piper models? Piper will download them when used again.',
      )
    )
      change('piper', 'remove-models');
  });
  window.addEventListener('hlas:settings-visibility', () => {
    if (visible()) poll();
    else clearTimeout(timer);
  });
  window.addEventListener('hlas:ui-language', () => {
    signature = '';
    render(true);
  });
  window.addEventListener('pagehide', () => {
    disposed = true;
    clearTimeout(timer);
  });
})();
