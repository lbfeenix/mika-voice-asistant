const origin = 'http://127.0.0.1:4173';
const t = (value) => window.HlasI18n?.t(value) ?? value;
// God's Eye View v2 share tokens in the pinned local release.
const layerTokens = {
  4: 'air-quality',
  a: 'ais-live-vessels',
  p: 'alpr-cameras',
  h: 'bhote-koshi-2026',
  z: 'bhote-koshi-locator',
  b: 'bikeshare',
  c: 'cctv',
  n: 'directions',
  8: 'drone-airspace',
  e: 'earthquakes',
  2: 'fire-perimeters',
  f: 'flights',
  3: 'gnss-integrity',
  q: 'local-dams',
  d: 'local-datacenters',
  w: 'local-firms',
  m: 'military',
  g: 'military-awareness',
  i: 'military-installations',
  '00': 'news',
  r: 'radio',
  '02': 'rail',
  1: 'recent-imagery',
  x: 'rocket-launches',
  5: 's2-ghostmaps',
  s: 'satellites',
  6: 'sea-marks',
  '01': 'shipwrecks',
  7: 'ski-pistes',
  0: 'street-level',
  u: 'telegeography-submarine-cables',
  t: 'traffic',
  j: 'transit',
  y: 'weather-cyclones',
  l: 'weather-lightning',
  v: 'weather-radar',
  o: 'weather-satellite',
  9: 'wildlife-sightings',
  k: 'wind',
};
export function mapLayersFromHash(hash) {
  const state = new URLSearchParams(hash.replace(/^#/, ''));
  if (state.get('v') !== '2' || !state.has('l')) return null;
  const tokens = state.get('l') ? state.get('l').split('.') : [];
  if (tokens.some((token) => !Object.hasOwn(layerTokens, token))) return null;
  return tokens.map((token) => layerTokens[token]);
}
async function request(body, signal) {
  const response = await fetch('/api/visual/world', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Local-Token': window.HlasSettings.csrf },
    body: JSON.stringify(body),
    signal,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(t(result.error));
  return result;
}
export function createWorldMap(parameters) {
  const element = document.createElement('div');
  element.className = 'workspace-world';
  const toolbar = document.createElement('div');
  const choices = document.createElement('select');
  choices.className = 'world-map-choices';
  choices.hidden = true;
  choices.setAttribute('aria-label', t('Select the intended place.'));
  let appliedIndex = -1;
  const sources = document.createElement('div');
  sources.className = 'workspace-toolbar';
  const frame = document.createElement('iframe');
  frame.title = "God's Eye View";
  frame.referrerPolicy = 'no-referrer';
  frame.setAttribute('allow', "microphone 'none'; camera 'none'; geolocation 'none'");
  toolbar.append(choices, sources);
  element.append(frame);
  let controller,
    contextId,
    ready = false,
    view = null,
    place = '',
    hash = '',
    pending = parameters,
    visible = false,
    sequence = 0,
    following = false,
    lastContext = '',
    pendingView = false,
    queuedSegment,
    loading = false,
    manualNavigation = false,
    acknowledgement,
    sending = false,
    sendTimer,
    mapSettings = null,
    initialStateReceived = false,
    frameGeneration = 0;
  const notifyError = (error) => window.HlasSettings.notify(error.message, true);
  function reportViewFailure() {
    if (!acknowledgement)
      window.HlasSettings.notify(t('The map could not display the requested view.'), true);
  }
  function post(message) {
    frame.contentWindow?.postMessage(message, origin);
  }
  function canEnableLayer(id) {
    const required = mapSettings?.requiredKeys?.[id];
    return (
      !required || mapSettings?.providerStatus?.keys?.some((key) => key.id === required && key.set)
    );
  }
  function requestedLayers(ids) {
    return (ids ?? []).filter((id) => {
      if (canEnableLayer(id)) return true;
      window.HlasSettings.notify(t('This map layer requires an access key.'), true);
      return false;
    });
  }
  function mapCenter() {
    const state = new URLSearchParams(hash.slice(1));
    return {
      latitude: state.has('lat') ? Number(state.get('lat')) : null,
      longitude: state.has('lon') ? Number(state.get('lon')) : null,
    };
  }
  function reloadMap(resetKeylessMap) {
    ready = sending = false;
    initialStateReceived = false;
    clearTimeout(sendTimer);
    const state = new URLSearchParams(hash.slice(1));
    if (state.has('l')) {
      const tokens = (state.get('l') || '')
        .split('.')
        .filter((token) => canEnableLayer(layerTokens[token]));
      state.set('l', tokens.join('.'));
    }
    if (resetKeylessMap && ['esri-imagery', 'osm'].includes(state.get('map'))) state.delete('map');
    hash = `#${state}`;
    frameGeneration++;
    frame.src = `${origin}/?embed=1${hash}`;
  }
  async function providerRequest(data) {
    if (!Number.isInteger(data.id) || !['settings', 'keys'].includes(data.action)) return;
    const generation = frameGeneration;
    const currentFrame = () => visible && frameGeneration === generation;
    try {
      const hadGoogle = mapSettings?.providerStatus?.keys?.some(
        (key) => key.id === 'google-maps' && key.set,
      );
      let updated = mapSettings;
      if (data.action === 'keys') {
        stopFollowing();
        cancel();
        const keys = Object.fromEntries(
          Object.entries(data.keys || {}).map(([name, value]) => [
            name,
            value === null ? '' : value,
          ]),
        );
        updated = await request({ action: 'keys', keys });
      } else if (!updated) updated = await request({ action: 'settings' });
      if (!currentFrame()) return;
      mapSettings = updated;
      post({
        type: 'mika:provider-response',
        id: data.id,
        status: mapSettings.providerStatus,
        saved: mapSettings.saved,
        requiredKeys: mapSettings.requiredKeys,
      });
      if (data.action === 'keys')
        setTimeout(() => {
          if (currentFrame())
            reloadMap(
              !hadGoogle &&
                mapSettings.providerStatus.keys.some((key) => key.id === 'google-maps' && key.set),
            );
        }, 100);
    } catch (error) {
      if (currentFrame())
        post({ type: 'mika:provider-response', id: data.id, error: error.message });
    }
  }
  function send() {
    if (!ready || !initialStateReceived || !view || !visible || !pendingView) return;
    pendingView = false;
    sending = true;
    clearTimeout(sendTimer);
    sendTimer = setTimeout(() => {
      sending = false;
      setLayers(mapLayersFromHash(hash) ?? []);
      reportViewFailure();
      acknowledgement?.finish(false);
      acknowledgement = null;
    }, 60000);
    post({ type: 'gev:view', id: ++sequence, view });
  }
  function confirmView() {
    return new Promise((resolve) => {
      const timeout = setTimeout(() => acknowledgement?.finish(false), 60000);
      acknowledgement = {
        finish(ok) {
          clearTimeout(timeout);
          resolve(ok);
        },
      };
    });
  }
  function cancel() {
    controller?.abort();
    controller = null;
    pendingView = false;
    acknowledgement?.finish(false);
    acknowledgement = null;
    if (contextId) {
      void request({ action: 'cancel', requestId: contextId }).catch(() => {});
      contextId = null;
    }
  }
  function stopFollowing() {
    following = false;
    queuedSegment = undefined;
    if (contextId) cancel();
  }
  function message(event) {
    if (event.origin !== origin || event.source !== frame.contentWindow) return;
    const data = event.data;
    if (data?.type === 'gev:ready') {
      ready = true;
      post({
        type: 'mika:connect',
        requiredKeys: mapSettings?.requiredKeys,
        status: mapSettings?.providerStatus,
        portableLayers: Object.values(layerTokens),
      });
      send();
    } else if (data?.type === 'gev:view-applied' && data.id === sequence) {
      clearTimeout(sendTimer);
      sending = false;
      if (data.ok) setLayers(view.layers);
      else setLayers(mapLayersFromHash(hash) ?? []);
      if (!data.ok) reportViewFailure();
      acknowledgement?.finish(data.ok);
      acknowledgement = null;
    } else if (
      data?.type === 'mika:world-state' &&
      typeof data.hash === 'string' &&
      data.hash.length < 64000
    ) {
      const previousState = new URLSearchParams(hash.slice(1));
      hash = data.hash.startsWith('#') ? data.hash : '';
      const state = new URLSearchParams(hash.slice(1));
      if (
        manualNavigation &&
        ['lat', 'lon'].some(
          (key) =>
            previousState.has(key) && state.has(key) && previousState.get(key) !== state.get(key),
        )
      ) {
        place = '';
        manualNavigation = false;
      }
      const actual = Array.isArray(data.layers)
        ? data.layers.filter((layer) => Object.values(layerTokens).includes(layer))
        : mapLayersFromHash(hash);
      if (actual && !initialStateReceived) {
        initialStateReceived = true;
        if (pendingView)
          view.layers = [...new Set([...actual.filter(canEnableLayer), ...view.layers])];
      }
      if (actual && !sending && !pendingView) setLayers(actual);
      send();
    } else if (data?.type === 'mika:provider-request') {
      void providerRequest(data);
    } else if (data?.type === 'mika:manual-navigation') {
      manualNavigation = true;
      stopFollowing();
    }
  }
  function renderSources(items) {
    sources.replaceChildren();
    for (const item of items.slice(0, 5)) {
      try {
        const url = new URL(item.url);
        if (!['https:', 'http:'].includes(url.protocol)) continue;
        const link = document.createElement('a');
        link.href = url.href;
        link.textContent = item.title || url.hostname;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        sources.append(link);
      } catch {
        /* Invalid external source URLs are omitted. */
      }
    }
  }
  function showChoices(items, requested, previousAnnotations) {
    choices.hidden = false;
    for (const choice of items) {
      const option = document.createElement('option');
      option.textContent = `${choice.label} (${choice.source})`;
      choices.append(option);
    }
    choices.onchange = () => {
      stopFollowing();
      void load({
        selection: items[choices.selectedIndex],
        layers: requested,
        previousAnnotations,
        confirm: true,
      }).catch(notifyError);
    };
  }
  async function load(params = {}) {
    cancel();
    const current = new AbortController();
    controller = current;
    if (!params.selection) {
      choices.hidden = true;
      choices.replaceChildren();
      choices.onchange = null;
      appliedIndex = -1;
    }
    choices.disabled = true;
    loading = true;
    try {
      if (!frame.hasAttribute('src')) {
        const started = await request({}, current.signal);
        if (current.signal.aborted) return;
        mapSettings = started.settings ?? mapSettings;
        frameGeneration++;
        frame.src = `${origin}/?embed=1${hash}`;
      }
      let result;
      if (params.context) {
        const currentContext = window.HlasChat.visualContext();
        const segment = params.segment || currentContext.segment;
        if (segment === lastContext && params.automatic) return;
        lastContext = segment;
        contextId = crypto.randomUUID();
        result = await request(
          {
            action: 'context',
            requestId: contextId,
            segment,
            context: currentContext.context,
            currentPlace: place,
            next: !!params.next,
          },
          current.signal,
        );
        renderSources(currentContext.sources);
      } else if (params.selection) {
        result = await request({ selection: params.selection }, current.signal);
      } else if (params.place) {
        const body = { place: params.place, placeType: params.placeType };
        if (params.nearView) {
          const center = mapCenter();
          if (Number.isFinite(center.latitude) && Number.isFinite(center.longitude))
            body.near = center;
        }
        result = await request(body, current.signal);
        renderSources([]);
      }
      if (current.signal.aborted) return;
      if (result?.view) {
        const requested = result.layers ?? params.layers ?? [];
        const available = requestedLayers(requested);
        const previousAnnotations = params.context
          ? (view?.annotations ?? [])
          : (params.previousAnnotations ?? []);
        if (result.choices) {
          contextId = null;
          stopFollowing();
          showChoices(result.choices, requested, previousAnnotations);
        }
        const annotations = [...previousAnnotations, ...(result.view.annotations ?? [])];
        const unique = [
          ...new Map(
            annotations.map((item) => [`${item.latitude}:${item.longitude}`, item]),
          ).values(),
        ].slice(-24);
        view = {
          ...result.view,
          annotations: unique,
          layers: [...new Set([...layers, ...available])],
        };
        manualNavigation = false;
        pendingView = true;
        const confirmation = params.confirm || result.choices ? confirmView() : null;
        send();
        if (confirmation && !(await confirmation)) {
          if (current.signal.aborted) return false;
          throw new Error(t('The map could not display the requested view.'));
        }
        place = result.place || params.place || '';
        appliedIndex = choices.selectedIndex;
        if (params.confirm && available.length !== requested.length) {
          throw new Error(t('This map layer requires an access key.'));
        }
      } else if (result?.unchanged && result.layers?.length) {
        const available = requestedLayers(result.layers);
        const added = available.filter((id) => !layers.has(id));
        if (added.length) {
          for (const id of added) layers.add(id);
          const confirmation = params.confirm ? confirmView() : null;
          applyLayers();
          if (confirmation && !(await confirmation)) {
            if (current.signal.aborted) return false;
            throw new Error(t('The map could not display the requested view.'));
          }
        }
        if (params.confirm && available.length !== result.layers.length) {
          throw new Error(t('This map layer requires an access key.'));
        }
      }
      contextId = null;
    } catch (error) {
      if (current.signal.aborted) return false;
      contextId = null;
      throw error;
    } finally {
      if (controller === current) {
        loading = false;
        choices.selectedIndex = appliedIndex;
        choices.disabled = false;
        if (following && queuedSegment && queuedSegment !== lastContext) {
          const segment = queuedSegment;
          queuedSegment = undefined;
          void load({ context: true, segment, automatic: true }).catch(notifyError);
        }
      }
    }
  }
  function narrative(event) {
    if (!following || !visible) return;
    if (loading) queuedSegment = event.detail.text;
    else
      void load({ context: true, segment: event.detail.text, automatic: true }).catch(notifyError);
  }
  function speechState(event) {
    if (!event.detail.busy && !window.HlasChat.visualContext().answering) {
      following = false;
      queuedSegment = undefined;
    }
  }
  const layers = new Set();
  function setLayers(actual) {
    layers.clear();
    for (const id of actual) layers.add(id);
  }
  function applyLayers() {
    const state = new URLSearchParams(hash.slice(1));
    if (!state.has('lat') || !state.has('lon')) return;
    view = {
      ...view,
      camera: {
        lat: Number(state.get('lat')),
        lon: Number(state.get('lon')),
        altitude_m: Number(state.get('alt')),
        heading_deg: Number(state.get('heading') ?? 0),
        pitch_deg: Number(state.get('pitch') ?? -90),
      },
      layers: [...layers],
    };
    pendingView = true;
    send();
  }
  const stopEvents = ['hlas:speech-stop', 'hlas:interrupt', 'hlas:conversation-changing'];
  function hide() {
    visible = false;
    stopFollowing();
    cancel();
    window.removeEventListener('message', message);
    window.removeEventListener('hlas:speech-segment', narrative);
    window.removeEventListener('hlas:speech-state', speechState);
    for (const event of stopEvents) window.removeEventListener(event, stopFollowing);
    ready = false;
    sending = false;
    initialStateReceived = false;
    clearTimeout(sendTimer);
    pendingView = false;
    frameGeneration++;
    frame.removeAttribute('src');
  }
  return {
    element,
    toolbar,
    update(params) {
      pending = params;
    },
    show() {
      visible = true;
      window.addEventListener('message', message);
      window.addEventListener('hlas:speech-segment', narrative);
      window.addEventListener('hlas:speech-state', speechState);
      for (const event of stopEvents) window.addEventListener(event, stopFollowing);
      const params = pending || {};
      pending = null;
      if (params.context) following = true;
      if (params.place) following = false;
      return load(params);
    },
    context() {
      return {
        place,
        ...mapCenter(),
        layers: [...layers],
      };
    },
    control(action) {
      if (!['zoom-in', 'zoom-out'].includes(action) || !ready) return false;
      stopFollowing();
      post({ type: 'mika:zoom', direction: action === 'zoom-in' ? 'in' : 'out' });
      return true;
    },
    hide,
    dispose: hide,
  };
}
if (typeof document !== 'undefined') {
  window.HlasWorkspace.register('world', {
    label: 'World map',
    create: createWorldMap,
    keepAliveWhenHidden: true,
  });
  let unregister = [];
  async function availability() {
    const response = await fetch('/api/visual/world', {
      headers: { 'X-Local-Token': window.HlasSettings.csrf },
    });
    const result = await response.json();
    for (const remove of unregister) remove();
    unregister = [];
    if (result.available) {
      unregister.push(
        window.HlasReactions.registerOperation('visual-world', (ticket) =>
          window.HlasWorkspace.open('world', {
            place: ticket.place,
            placeType: ticket.placeType,
            nearView: ticket.nearView,
            layers: ticket.layers,
            confirm: ticket.modelAction,
          }),
        ),
      );
      unregister.push(
        window.HlasReactions.registerOperation('visual-world-next', (ticket) =>
          window.HlasWorkspace.open('world', {
            context: true,
            segment: window.HlasSpeech?.nextAnswerText,
            next: true,
            confirm: ticket.modelAction,
          }),
        ),
      );
      unregister.push(
        window.HlasReactions.registerOperation('visual-world-context', (ticket) =>
          window.HlasWorkspace.open('world', { context: true, confirm: ticket.modelAction }),
        ),
      );
    }
    if (!result.available && window.HlasWorkspace.active?.type === 'world')
      window.HlasWorkspace.close();
    document.getElementById('openWorldMap').disabled = !result.available;
    window.dispatchEvent(new Event('hlas:local-commands-changed'));
  }
  window.addEventListener('hlas:online-policy', () =>
    availability().catch((error) => window.HlasSettings.notify(error.message, true)),
  );
  availability().catch((error) => window.HlasSettings.notify(error.message, true));
}
