if (window.parent !== window && new URLSearchParams(location.search).get('embed') === '1') {
  // Runs inside the embedded, loopback-only map. The host retains the share view.
  let host;
  let lastHash;
  let stateReported = false;
  let requestId = 0;
  let configuredKeys = {};
  let visibilityGuardInstalled = false;
  let requiredKeys = {};
  let portableLayers = null;
  const providerRequests = new Map();
  window.mikaMapProviderDisabled = (id) =>
    ['google-maps', 'mapillary', 'worldnewsapi', 'openaq', 'firms', 'aisstream'].includes(id) &&
    !configuredKeys[id];
  window.mikaMapLayerDisabled = (id) =>
    Boolean(requiredKeys[id] && window.mikaMapProviderDisabled(requiredKeys[id]));
  window.mikaMapPreserveLayer = (id) => portableLayers && !portableLayers.has(id);

  function report(message) {
    if (host) window.parent.postMessage(message, host);
  }
  function updateKeyStatus(data) {
    if (data.requiredKeys) requiredKeys = data.requiredKeys;
    if (data.status?.keys) {
      configuredKeys = Object.fromEntries(data.status.keys.map((key) => [key.id, key.set]));
      window.mikaMapApplication?.data?.presentation?.panel?.rerender();
    }
  }
  function sendProviderRequests() {
    if (!host) return;
    for (const [id, request] of providerRequests) {
      if (request.sent) continue;
      request.sent = true;
      report({ type: 'mika:provider-request', id, action: request.action, keys: request.keys });
    }
  }
  window.mikaProviderFetch = (url, options = {}) => {
    if (!['/api/setup/status', '/api/setup/keys'].includes(url)) return fetch(url, options);
    const id = ++requestId;
    return new Promise((resolve, reject) => {
      const request = {
        action: url === '/api/setup/status' ? 'settings' : 'keys',
        keys: options.body ? JSON.parse(options.body) : undefined,
        resolve,
        reject,
      };
      providerRequests.set(id, request);
      options.signal?.addEventListener(
        'abort',
        () => {
          providerRequests.delete(id);
          reject(options.signal.reason);
        },
        { once: true },
      );
      sendProviderRequests();
    });
  };
  window.addEventListener('message', (event) => {
    if (
      event.source !== window.parent ||
      !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(event.origin)
    )
      return;
    if (event.data?.type === 'mika:connect') {
      host = event.origin;
      lastHash = null;
      stateReported = false;
      if (Array.isArray(event.data.portableLayers))
        portableLayers = new Set(event.data.portableLayers);
      updateKeyStatus(event.data);
      report({ type: 'mika:connected' });
      sendProviderRequests();
    } else if (event.origin === host && event.data?.type === 'mika:provider-response') {
      const request = providerRequests.get(event.data.id);
      if (!request) return;
      providerRequests.delete(event.data.id);
      const status = event.data.status;
      updateKeyStatus(event.data);
      const body =
        request.action === 'settings'
          ? status
          : { ok: !event.data.error, status, saved: event.data.saved, error: event.data.error };
      request.resolve(
        new Response(JSON.stringify(body || { error: event.data.error }), {
          status: event.data.error ? 400 : 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    } else if (event.origin === host && event.data?.type === 'mika:zoom') {
      const state = new URLSearchParams(location.hash.slice(1));
      const altitude = Number(state.get('alt'));
      if (!Number.isFinite(altitude) || altitude <= 0) return;
      const factor = event.data.direction === 'in' ? 0.6 : 1.65;
      state.set('alt', String(Math.max(100, Math.min(30000000, Math.round(altitude * factor)))));
      location.hash = state.toString();
    }
  });
  for (const name of ['pointerdown', 'wheel', 'keydown']) {
    window.addEventListener(name, () => report({ type: 'mika:manual-navigation' }), {
      capture: true,
      passive: true,
    });
  }
  setInterval(() => {
    const manager = window.mikaMapApplication?.data?.dataManager;
    if (manager && host && !visibilityGuardInstalled) {
      visibilityGuardInstalled = true;
      manager.addVisibilityGuard(({ layerId, enabled }) =>
        enabled && window.mikaMapLayerDisabled(layerId)
          ? 'This map layer requires an access key.'
          : null,
      );
      for (const layer of manager.getAll()) {
        if (layer.enabled && window.mikaMapLayerDisabled(layer.id)) {
          void manager
            .setEnabled(layer.id, false, { origin: 'programmatic' })
            .catch((error) => console.error('Could not disable the unavailable map layer.', error));
        }
      }
    }
    if (!host || !manager || (stateReported && location.hash === lastHash)) return;
    lastHash = location.hash;
    stateReported = true;
    const layers = manager
      .getAll()
      .filter((layer) => layer.enabled && portableLayers?.has(layer.id))
      .map((layer) => layer.id);
    report({ type: 'mika:world-state', hash: lastHash, layers });
  }, 250);
}
