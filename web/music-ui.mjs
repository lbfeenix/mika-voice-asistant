import { MusicSources } from './music-sources.mjs';
import { MUSIC_TIMING_DEFAULTS, musicTiming } from './music-timing.mjs';

export function mountMusicPanel(document, window, input = new MusicSources(window)) {
  if (!document.getElementById('musicPanel')) return () => {};
  const el = (id) => document.getElementById(id),
    source = el('musicSource');
  const t = (text) => window.HlasI18n?.t(text) || text;
  const renderOutput = (id, render) =>
    window.HlasSettings?.renderOutput ? window.HlasSettings.renderOutput(id, render) : render();
  let version = 0,
    frameId = null,
    clock = null,
    frames = 0,
    onsets = 0,
    firstTime = null,
    lastPaint = -Infinity,
    lastSampleAt = -Infinity,
    features = null;
  let statusKey = 'Music analysis is off.',
    errorText = '',
    isError = false,
    starting = false,
    danceRequest = 0,
    musicListening = false;
  const native = () => !['local-player', 'microphone', 'shared'].includes(source.value);
  let outputVersion = 0,
    nativeReady = true,
    nativeText = '',
    disposed = false;
  let resourcePaused = false,
    resourceResume = null;
  const output = el('musicOutput'),
    refresh = el('musicRefreshOutputs');
  const dance = el('musicDance'),
    danceIntensity = el('musicDanceIntensity');
  const danceRhythm = el('musicDanceRhythm');
  const danceRandomTurning = el('musicDanceRandomTurning');
  const timingFields = {
    hold: 'musicTempoHold',
    fade: 'musicTempoFade',
    attack: 'musicDanceAttack',
    release: 'musicDanceRelease',
  };
  const readTiming = (previous = MUSIC_TIMING_DEFAULTS) =>
    musicTiming(
      Object.fromEntries(
        Object.entries(timingFields).map(([key, id]) => [
          key,
          el(id).validity.valid ? Number(el(id).value) : previous[key],
        ]),
      ),
    );
  let timing = readTiming();
  const timingChange = () => {
    timing = readTiming(timing);
    publishState();
  };
  const toggle = el('musicAnalysis'),
    toolbarStatus = el('conversationMusicStatus');
  function syncToggle() {
    if (!toggle) return;
    const active = starting || input.running;
    toggle.checked = active;
    toggle.disabled = !active && !nativeReady;
    if (toggle.getAttribute('aria-busy') !== String(starting))
      toggle.setAttribute('aria-busy', String(starting));
    const title = t(
      active
        ? 'Stop music analysis'
        : native() && !nativeReady
          ? nativeText
          : 'Start music analysis',
    );
    if (toggle.title !== title) toggle.title = title;
    if (toolbarStatus) {
      toolbarStatus.hidden = !isError;
      const text = t(statusKey) + (errorText ? ' ' + t(errorText) : '');
      if (toolbarStatus.textContent !== text) toolbarStatus.textContent = text;
      toolbarStatus.classList.toggle('error', isError);
    }
  }
  function publishState() {
    const running = input.running;
    window.dispatchEvent(
      new window.CustomEvent('hlas:music-state', {
        detail: {
          running,
          source: source.value,
          dance: dance.checked,
          intensity: Number(danceIntensity.value),
          rhythm: danceRhythm.value,
          randomTurning: !!danceRandomTurning?.checked,
          timing,
        },
      }),
    );
    syncToggle();
  }
  const stopDancing = ({ cancel = true } = {}) => {
    danceRequest++;
    if (cancel) window.HlasReactions?.cancel();
    dance.checked = false;
    dance.dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  function addSources(catalog) {
    for (const item of catalog.sources)
      if (![...source.options].some((option) => option.value === item.id))
        source.add(new window.Option(item.label, item.id));
  }
  async function discoverSources() {
    try {
      const catalog = await input.catalog();
      if (disposed) return;
      const selected = source.value;
      addSources(catalog);
      window.HlasSettings?.restoreSelect('musicSource');
      if (source.value !== selected) sourceHint();
    } catch {}
  }
  async function refreshOutputs() {
    const current = ++outputVersion,
      id = source.value;
    toggle.disabled = true;
    refresh.disabled = true;
    nativeReady = false;
    nativeText = 'Loading audio outputs…';
    el('musicNativeStatus').textContent = t(nativeText);
    syncToggle();
    try {
      const catalog = await input.catalog();
      if (current !== outputVersion || id !== source.value) return;
      addSources(catalog);
      const item = catalog.sources.find((item) => item.id === id),
        selected = output.value;
      output.replaceChildren(new window.Option(t('System default audio output'), ''));
      for (const device of item?.devices || [])
        output.add(new window.Option(device.name, device.id));
      if ([...output.options].some((option) => option.value === selected)) output.value = selected;
      window.HlasSettings?.restoreSelect('musicOutput');
      nativeReady = !!item?.available;
      nativeText = nativeReady
        ? 'Audio output list is ready.'
        : item?.error || 'Native music source is unavailable.';
    } catch (error) {
      if (current !== outputVersion) return;
      nativeText = error.message;
    } finally {
      if (current === outputVersion) {
        el('musicNativeStatus').textContent = t(nativeText);
        refresh.disabled = input.running || starting;
        toggle.disabled = !input.running && !starting && !nativeReady;
        syncToggle();
      }
    }
  }
  const sourceHint = () => {
    outputVersion++;
    el('musicSharedHelp').hidden = source.value !== 'shared';
    el('musicNativeControls').hidden = !native();
    nativeReady = !native();
    toggle.disabled = !nativeReady && !input.running && !starting;
    if (native()) void refreshOutputs();
    syncToggle();
  };
  function status(key, error = false, detail = '') {
    statusKey = key;
    isError = error;
    errorText = detail;
    renderOutput('musicStatus', () => {
      const text = t(key) + (detail ? ' ' + t(detail) : '');
      if (el('musicStatus').textContent !== text) el('musicStatus').textContent = text;
      el('musicStatus').className = error ? 'hint error' : 'hint';
    });
    syncToggle();
  }
  function readings() {
    renderOutput('musicLevel', paintReadings);
  }
  function paintReadings() {
    const format = (value, digits = 0) =>
      value.toLocaleString(window.HlasI18n?.locale || 'en-US', { maximumFractionDigits: digits });
    el('musicLevel').textContent = features
      ? format(20 * Math.log10(Math.max(features.rms, 1e-6)), 1) + ' dBFS'
      : '—';
    el('musicTempo').textContent = features?.bpm ? format(features.bpm, 1) + ' BPM' : '—';
    el('musicConfidence').textContent = features ? format(features.confidence * 100) + ' %' : '—';
    const tempoText = !features
      ? 'Tempo analysis is waiting for audio.'
      : features.tempoState === 'coasting'
        ? 'Tempo is being confirmed after an irregular or missing beat.'
        : Number.isFinite(features.bpm)
          ? 'Tempo is tracking the detected beat.'
          : 'Searching for a regular beat.';
    const tempoStatus = t(tempoText);
    if (el('musicTempoStatus').textContent !== tempoStatus)
      el('musicTempoStatus').textContent = tempoStatus;
    el('musicFrames').textContent = format(frames);
    el('musicOnsets').textContent = format(onsets);
    el('musicDuration').textContent = format(features ? features.time - firstTime : 0, 1) + ' s';
    for (const [id, value] of [
      ['musicEnergy', features?.energy],
      ['musicBass', features?.bands.bass],
      ['musicMid', features?.bands.mid],
      ['musicTreble', features?.bands.treble],
    ])
      el(id).value = value || 0;
  }
  function musicReaction(event) {
    const current = version,
      valid = () =>
        current === version && (event === 'music-start' ? input.running : !input.running);
    const action = (animation, canPlay = valid) =>
      window.HlasAvatarReactions?.playEvent(event, animation, canPlay);
    if (window.HlasReactions)
      window.HlasReactions.run(event, {
        valid,
        action,
        stop: () => window.HlasAvatarReactions?.stop(),
      });
  }
  function finish(key = 'Music analysis is off.', react = false) {
    const wasListening = musicListening;
    musicListening = false;
    danceRequest++;
    version++;
    starting = false;
    input.stop();
    stopClock();
    toggle.disabled = native() && !nativeReady;
    source.disabled = false;
    output.disabled = false;
    refresh.disabled = false;
    features = null;
    frames = 0;
    onsets = 0;
    firstTime = null;
    lastPaint = -Infinity;
    lastSampleAt = -Infinity;
    readings();
    status(key);
    publishState();
    if (react && wasListening) musicReaction('music-stop');
  }
  function stopClock() {
    window.cancelAnimationFrame(frameId);
    frameId = null;
    clock?.terminate();
    clock = null;
  }
  function startClock() {
    stopClock();
    if (document.hidden && window.Worker) {
      const worker = new window.Worker('/music-clock.js');
      clock = worker;
      worker.onmessage = () => {
        if (clock === worker) tick(window.performance.now());
      };
      worker.postMessage(null);
    } else {
      frameId = window.requestAnimationFrame(tick);
    }
  }
  function tick(now) {
    if (!input.running) {
      finish('Music sharing ended.', true);
      return;
    }
    try {
      const next = input.sample();
      if (next) {
        features = next;
        lastSampleAt = now;
        firstTime ??= next.time;
        frames++;
        if (next.onset) onsets++;
        publishState();
        window.dispatchEvent(
          new window.CustomEvent('hlas:music-features', { detail: { features: next } }),
        );
      }
      if (!document.hidden && now - lastPaint >= 100) {
        readings();
        lastPaint = now;
        status(
          now - lastSampleAt > 500
            ? source.value === 'local-player'
              ? 'Waiting for the local player to play music…'
              : native()
                ? 'Waiting for native audio data…'
                : 'Audio processing is paused by the browser.'
            : features?.silent
              ? 'Analyzing locally · silence or very quiet input.'
              : 'Analyzing audio locally.',
        );
      }
    } catch (error) {
      finish();
      status('Music analysis failed.', true, error.message);
      return;
    }
    if (clock) clock.postMessage(null);
    else frameId = window.requestAnimationFrame(tick);
  }
  async function begin({ react = true, reportFailure = false } = {}) {
    if (window.HlasResources?.active) return false;
    finish();
    const current = version,
      reactionRevision = window.HlasReactions?.revision;
    starting = true;
    toggle.disabled = true;
    source.disabled = true;
    output.disabled = true;
    refresh.disabled = true;
    status(
      source.value === 'local-player'
        ? 'Waiting for the local player to play music…'
        : native()
          ? 'Starting local audio capture…'
          : 'Choose or allow a music audio source…',
    );
    try {
      const options = native()
        ? { outputId: output.value }
        : { deviceId: el('microphone')?.value || undefined };
      const ready = await input.start(source.value, options);
      if (current !== version) return;
      if (!ready) {
        finish();
        return;
      }
      musicListening = true;
      status('Analyzing audio locally.');
      publishState();
      startClock();
      if (react && reactionRevision === window.HlasReactions?.revision)
        musicReaction('music-start');
      return true;
    } catch (error) {
      if (current !== version) return;
      finish();
      const detail = ['NotAllowedError', 'SecurityError'].includes(error.name)
        ? 'Audio access was denied. Allow access and try again.'
        : error.name === 'NotFoundError'
          ? 'No audio input device was found.'
          : error.name === 'AbortError'
            ? 'Audio source selection was cancelled.'
            : error.message;
      status('Music analysis failed.', true, detail);
      if (reportFailure)
        throw Object.assign(error, {
          kind: ['NotAllowedError', 'SecurityError', 'AbortError'].includes(error.name)
            ? 'rejection'
            : 'error',
        });
    } finally {
      if (current === version) {
        starting = false;
        syncToggle();
      }
    }
  }
  // A source picker may temporarily hide this page. Keep its result/error visible
  // instead of cancelling the pending request before we can inspect its tracks.
  async function operateMusic(event, ticket, { fromCheckbox = false } = {}) {
    if (event === 'music-stop') resourceResume = null;
    if (window.HlasResources?.active && !['music-stop', 'dance-stop'].includes(event)) return false;
    if (event === 'music-stop') {
      finish();
      return true;
    }
    if (event === 'dance-stop') {
      stopDancing({ cancel: false });
      return true;
    }
    if (starting)
      throw Object.assign(Error('Music capture is already being prepared.'), { kind: 'rejection' });
    if (!input.running && toggle.disabled)
      throw Object.assign(Error(nativeText || 'Native music source is unavailable.'), {
        kind: 'rejection',
      });
    if (event === 'dance-start' && !fromCheckbox) {
      dance.checked = false;
      dance.dispatchEvent(new window.Event('change', { bubbles: true }));
    }
    const ready = input.running || (await begin({ react: false, reportFailure: true }));
    if (!ready) return false;
    if (event === 'dance-start' && !fromCheckbox) {
      if (window.HlasReactions.definition(event)?.timing === 'before') await ticket.done;
      if (!ticket.valid()) return;
      dance.checked = true;
      dance.dispatchEvent(new window.Event('change', { bubbles: true }));
    }
    return true;
  }
  function requestMusic(event, options) {
    return window.HlasReactions.request(event, {
      operation: (ticket) => operateMusic(event, ticket, options),
    });
  }
  const operationCleanup = ['music-start', 'music-stop', 'dance-start', 'dance-stop'].map((event) =>
    window.HlasReactions?.registerOperation?.(event, (ticket) => operateMusic(event, ticket)),
  );
  const startClick = () => {
    resourceResume = null;
    return window.HlasReactions ? requestMusic('music-start') : begin();
  };
  const stopClick = () =>
      window.HlasReactions ? requestMusic('music-stop') : finish('Music analysis is off.', true),
    hide = () => {
      if (musicListening) startClock();
      if (!document.hidden) void resumeMusic();
    };
  const toggleClick = () => {
    if (starting || input.running) stopClick();
    else if (!toggle.disabled) void startClick();
  };
  // Programmatic changes only publish state; user activation requests the event.
  const danceClick = () => {
    publishState();
    if (window.HlasReactions)
      requestMusic(dance.checked ? 'dance-start' : 'dance-stop', { fromCheckbox: true });
  };
  const musicEvents = new Set(['music-start', 'music-stop', 'dance-start', 'dance-stop']);
  const vocabulary = (event) => {
    for (const definition of window.HlasReactions?.library || [])
      if (definition.enabled && musicEvents.has(definition.event)) {
        event.detail.phrases.push(...definition.phrases.cs, ...definition.phrases.en);
      }
  };
  const command = (event) => {
    const definition = window.HlasReactions?.match(event.detail.text, {
      peek: !!event.detail.probe,
    });
    if (!definition || !musicEvents.has(definition.event)) return;
    event.preventDefault();
    event.detail.status = t(
      definition.event === 'music-stop'
        ? 'Music analysis is off.'
        : definition.event === 'dance-stop'
          ? 'Music movement is off.'
          : 'Music analysis requested.',
    );
    if (!event.detail.probe) requestMusic(definition.event);
  };
  const leave = () => {
      resourceResume = null;
      finish();
    },
    language = () => {
      readings();
      status(statusKey, isError, errorText);
      el('musicNativeStatus').textContent = t(nativeText);
      if (output.options[0]) output.options[0].textContent = t('System default audio output');
    };
  toggle?.addEventListener('change', toggleClick);
  dance.addEventListener('click', danceClick);
  window.addEventListener('hlas:music-command', command);
  window.addEventListener('hlas:animation-vocabulary', vocabulary);
  window.addEventListener('hlas:stop-all', leave);
  async function resumeMusic() {
    if (disposed || resourcePaused || document.hidden || !resourceResume) return;
    if (
      resourceResume.source !== source.value ||
      resourceResume.output !== output.value ||
      resourceResume.microphone !== el('microphone')?.value
    ) {
      resourceResume = null;
      return;
    }
    if (resourceResume.source === 'shared') {
      status('Click Start music analysis to share audio again.');
      return;
    }
    resourceResume = null;
    await begin({ react: false });
  }
  const resourceChanged = () => {
    const paused = !!window.HlasResources?.active;
    if (paused === resourcePaused) return;
    resourcePaused = paused;
    if (paused) {
      resourceResume =
        input.running || starting
          ? { source: source.value, output: output.value, microphone: el('microphone')?.value }
          : null;
      finish();
    } else void resumeMusic();
  };
  const sourceChanged = () => {
    resourceResume = null;
    sourceHint();
  };
  const cancelResume = () => {
    resourceResume = null;
  };
  window.addEventListener('hlas:resource-state', resourceChanged);
  source.addEventListener('change', sourceChanged);
  output.addEventListener('change', cancelResume);
  el('microphone')?.addEventListener('change', cancelResume);
  sourceHint();
  refresh.addEventListener('click', refreshOutputs);
  dance.addEventListener('change', publishState);
  danceIntensity.addEventListener('change', publishState);
  danceRhythm.addEventListener('change', publishState);
  danceRandomTurning?.addEventListener('change', publishState);
  for (const id of Object.values(timingFields)) {
    el(id).addEventListener('input', timingChange);
    el(id).addEventListener('change', timingChange);
  }
  if (input.catalog) void discoverSources();
  document.addEventListener('visibilitychange', hide);
  window.addEventListener('pagehide', leave);
  window.addEventListener('hlas:ui-language', language);
  language();
  publishState();
  return () => {
    for (const cleanup of operationCleanup) cleanup?.();
    finish();
    toggle?.removeEventListener('change', toggleClick);
    dance.removeEventListener('click', danceClick);
    window.removeEventListener('hlas:music-command', command);
    window.removeEventListener('hlas:animation-vocabulary', vocabulary);
    window.removeEventListener('hlas:stop-all', leave);
    window.removeEventListener('hlas:resource-state', resourceChanged);
    resourceResume = null;
    source.removeEventListener('change', sourceChanged);
    output.removeEventListener('change', cancelResume);
    el('microphone')?.removeEventListener('change', cancelResume);
    disposed = true;
    outputVersion++;
    refresh.removeEventListener('click', refreshOutputs);
    dance.removeEventListener('change', publishState);
    danceIntensity.removeEventListener('change', publishState);
    danceRhythm.removeEventListener('change', publishState);
    danceRandomTurning?.removeEventListener('change', publishState);
    for (const id of Object.values(timingFields)) {
      el(id).removeEventListener('input', timingChange);
      el(id).removeEventListener('change', timingChange);
    }
    document.removeEventListener('visibilitychange', hide);
    window.removeEventListener('pagehide', leave);
    window.removeEventListener('hlas:ui-language', language);
  };
}

if (typeof document !== 'undefined') mountMusicPanel(document, window);
