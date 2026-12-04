(() => {
  'use strict';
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
  function node(tag, text, className) {
    const result = document.createElement(tag);
    if (text) result.textContent = text;
    if (className) result.className = className;
    return result;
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
        const card = node('fieldset', '', 'component-item form-fieldset');
        card.append(node('legend', t(item.name)), node('p', t(item.description), 'hint'));
        if (item.id === 'cosyvoice')
          card.append(
            node(
              'p',
              t('Mika no longer needs CosyVoice. It is kept for possible future use.'),
              'hint component-unused',
            ),
          );
        card.append(
          node(
            'p',
            t(item.runtimeReady ? 'Runtime installed' : 'Runtime not installed') +
              ' · ' +
              t(item.modelReady ? 'Models available' : 'Models not downloaded'),
          ),
        );
        if (item.enabled === false)
          card.append(
            node(
              'p',
              t('Component is disabled until it is installed again.'),
              'hint component-unused',
            ),
          );
        if (item.legacyAvailable)
          card.append(
            node(
              'p',
              t('Existing STT in the main environment is still available. It is not removed here.'),
              'hint',
            ),
          );
        const sizes = node('dl');
        for (const [label, value] of [
          ['Estimated download', item.downloadEstimateBytes],
          ['Estimated installed size', item.installedEstimateBytes],
          ['Required free space', item.requiredFreeBytes],
        ])
          sizes.append(node('dt', t(label)), node('dd', size(value)));
        card.append(sizes);
        const measuredSizes = node('dl', '', 'component-measured-sizes');
        for (const [label, value] of [
          ['Environment disk allocation', item.sizes.runtime.allocatedBytes],
          ['Retained models disk allocation', item.sizes.models.allocatedBytes],
        ])
          measuredSizes.append(node('dt', t(label)), node('dd', size(value)));
        card.append(measuredSizes);
        if (item.id === 'cosyvoice') {
          const storage = node('dl', '', 'component-measured-sizes');
          storage.append(
            node('dt', t('Helper files – disk space used')),
            node('dd', size(item.sizes.helpers?.allocatedBytes)),
            node('dt', t('CosyVoice installer cache')),
            node('dd', size(item.sizes.installerCache?.allocatedBytes)),
          );
          card.append(storage);
        }
        if (state.freeBytes < item.requiredFreeBytes)
          card.append(node('p', t('Not enough free disk space for this component.'), 'hint'));
        if (!item.manageable) card.append(node('p', t(item.reason), 'hint'));
        if (item.measurementError) card.append(node('p', t(item.measurementError), 'hint'));
        const actions = node('div', '', 'component-actions');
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
        if (item.id === 'cosyvoice')
          controls.push([
            'clear-cache',
            'Clear cache',
            !(item.sizes.installerCache?.fileBytes > 0),
          ]);
        for (const [action, label, unavailable] of controls) {
          const button = node('button', t(label), 'secondary');
          button.type = 'button';
          button.disabled = pending() || unavailable;
          button.addEventListener('click', () => {
            if (
              action === 'remove-models' &&
              !confirmRemoval('Remove the downloaded models for this component and disable it?')
            )
              return;
            change(item.id, action);
          });
          actions.append(button);
        }
        card.append(actions);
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
