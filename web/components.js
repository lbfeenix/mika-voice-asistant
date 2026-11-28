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
        card.append(
          node(
            'p',
            t(item.runtimeReady ? 'Runtime installed' : 'Runtime not installed') +
              ' · ' +
              t(item.modelReady ? 'Models available' : 'Models not downloaded'),
          ),
        );
        if (item.enabled === false)
          card.append(node('p', t('Component is disabled until it is installed again.'), 'hint'));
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
          const storage = node('dl');
          const totalBytes = item.sizes.managedStorage?.allocatedBytes;
          const runtimeBytes = item.sizes.runtime.allocatedBytes;
          const helperBytes =
            Number.isFinite(totalBytes) && Number.isFinite(runtimeBytes)
              ? Math.max(0, totalBytes - runtimeBytes)
              : null;
          storage.append(
            node('dt', t('Helpers and cache – disk space used')),
            node('dd', size(helperBytes)),
          );
          card.append(storage);
        }
        if (state.freeBytes < item.requiredFreeBytes)
          card.append(node('p', t('Not enough free disk space for this component.'), 'hint'));
        if (!item.manageable) card.append(node('p', t(item.reason), 'hint'));
        if (item.measurementError) card.append(node('p', t(item.measurementError), 'hint'));
        const actions = node('div', '', 'component-actions');
        for (const [action, label] of [
          ['install', item.present ? 'Repair or retry installation' : 'Install component'],
          ['uninstall', 'Uninstall environment'],
        ]) {
          const button = node('button', t(label), action === 'uninstall' ? 'secondary' : '');
          button.type = 'button';
          button.disabled =
            busy() ||
            requesting ||
            !item.manageable ||
            (action === 'uninstall' && !item.present) ||
            (action === 'install' && state.freeBytes < item.requiredFreeBytes);
          button.addEventListener('click', () => change(item.id, action));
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
      t('Shared installer cache') + ': ' + size(state.sharedInstallerCache?.fileBytes);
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
      if (finished) window.HlasSpeech?.reloadVoices();
    } catch (error) {
      if (current !== revision || disposed) return;
      localError = error.message;
      render();
    } finally {
      if (current === revision && !disposed && visible())
        timer = setTimeout(poll, busy() || state.measuring ? 1500 : 10000);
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
      if (!['queued', 'running'].includes(result.operation.phase))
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
