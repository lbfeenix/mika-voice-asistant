function create(parameters) {
  const element = document.createElement('div');
  element.className = 'workspace-astronomy';
  const settingsPanel = document
    .getElementById('astronomySettingsTemplate')
    .content.firstElementChild.cloneNode(true);
  const stage = document.createElement('div');
  stage.className = 'workspace-astronomy-stage';
  element.append(stage);
  const settings = window.HlasSettings;
  let { mode, ...layers } = settings.get('workspaceAstronomy');
  const save = () => settings.saveWorkspaceAstronomy({ mode, ...layers });
  let savedView;
  const boxes = [...settingsPanel.querySelectorAll('[data-layer]')];
  const selectTab = window.HlasDialogs.tabs(
    settingsPanel.querySelector('[role="tablist"]'),
    (tab) => {
      mode = tab.dataset.mode;
      window.HlasAstronomy.setMode(mode, layers);
      void save();
    },
  );
  for (const box of boxes) {
    box.onchange = () => {
      layers[box.dataset.layer] = box.checked;
      window.HlasAstronomy.setMode(mode, layers);
      void save();
    };
  }
  function update(params) {
    if (params.mode) {
      mode = params.mode === 'solar' ? 'solar' : 'earth';
      if (params.mode !== 'solar') {
        layers.magnetic = params.mode === 'magnetic';
        layers.satellites = params.mode === 'satellites';
      }
    } else if (Object.hasOwn(params, 'sun')) mode = params.sun ? 'solar' : 'earth';
    else return;
    void save();
  }
  update(parameters);
  const hide = () => {
    savedView = window.HlasAstronomy.snapshot();
    window.HlasAstronomy.setActive(false);
  };
  return {
    element,
    settingsPanel,
    resetView: () => window.HlasAstronomy.reset(),
    update,
    show() {
      window.HlasAstronomy.mount(stage, mode, layers);
      if (savedView) {
        window.HlasAstronomy.restore(savedView);
        savedView = undefined;
      }
      selectTab(settingsPanel.querySelector(`[data-mode="${mode}"]`));
      for (const box of boxes) box.checked = layers[box.dataset.layer];
    },
    context() {
      return mode === 'earth' ? { mode, ...layers } : { mode };
    },
    hide,
    dispose: hide,
  };
}
window.HlasWorkspace.register('astronomy', { label: 'Astronomy', create });
