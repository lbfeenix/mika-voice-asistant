import { MusicAnalysis } from './music-analysis.mjs';
import { MusicEffects } from './music-effects.mjs';
import { mountMusicFolders } from './music-folders.mjs';
import { createNameComparator } from './library-order.mjs';
import { MusicQueue } from './music-queue.mjs';
import { mountWindowsMedia } from './windows-media.mjs';

const libraryUrl = '/api/music/library/';
const metadataBatchSize = 24;
const storageKey = 'hlas.musicPlayer.v1';
const preferenceFields = ['Background', 'Effect', 'Rate', 'Repeat', 'Search', 'Sort', 'Volume'];
const searchKey = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function readPlayerState(window) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey));
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) return saved;
  } catch (error) {
    console.warn('Could not read the music player state.', error);
  }
  return {};
}

function clockText(seconds) {
  const total = Math.floor(Number.isFinite(seconds) ? seconds : 0);
  const minutes = Math.floor(total / 60);
  return `${minutes}:${String(total % 60).padStart(2, '0')}`;
}

class PlayerMusicInput {
  constructor(graph, audio) {
    this.graph = graph;
    this.audio = audio;
    this.analysis = new MusicAnalysis();
  }

  start() {
    this.running = true;
    return true;
  }

  sample() {
    const graph = this.graph();
    if (!this.running || !graph || this.audio.paused || this.audio.seeking || this.audio.ended)
      return null;
    const { context, source } = graph;
    if (context.state !== 'running' || this.audio.readyState < 2) return null;
    if (!this.analyser) {
      this.analyser = context.createAnalyser();
      this.analyser.smoothingTimeConstant = 0;
      this.samples = new Float32Array(this.analyser.fftSize);
      this.spectrum = new Float32Array(this.analyser.frequencyBinCount);
      source.connect(this.analyser);
    }
    if (this.audio.currentSrc !== this.track || this.revision !== graph.revision) {
      this.track = this.audio.currentSrc;
      this.revision = graph.revision;
      this.analysis.reset();
    }
    const time = context.currentTime;
    if (this.analysis.lastTime !== null && time <= this.analysis.lastTime) return null;
    this.analyser.getFloatTimeDomainData(this.samples);
    this.analyser.getFloatFrequencyData(this.spectrum);
    return this.analysis.update(this.samples, this.spectrum, context.sampleRate, time);
  }

  stop() {
    this.running = false;
    if (this.analyser) this.graph()?.source.disconnect(this.analyser);
    this.analyser = null;
    this.analysis.reset();
  }
}

export function mountMusicPlayer(document, window) {
  const el = (name) => document.getElementById('musicPlayer' + name);
  const dialog = el('Dialog');
  if (!dialog) return;
  const compact = el('Compact');
  const compactTrack = el('CompactTrack');
  const transportNames = ['Mute', 'Volume', 'Previous', 'Toggle', 'Stop', 'Next', 'Seek'];
  const compactControls = Object.fromEntries(
    transportNames.map((name) => [name, compact.querySelector(`[data-music-control="${name}"]`)]),
  );
  const transports = [
    Object.fromEntries(transportNames.map((name) => [name, el(name)])),
    compactControls,
  ];
  const audio = el('Audio');
  const list = el('Queue');
  const directionButton = el('Direction');
  const template = el('QueueItem');
  const rows = new Map();
  const intensity = el('Intensity');
  const defaultIntensity = intensity.value;
  const intensities = new Map();
  const saved = readPlayerState(window);
  let storageWarning = false;
  function save(changes) {
    Object.assign(saved, changes);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(saved));
    } catch (error) {
      if (!storageWarning) console.warn('Could not save the music player state.', error);
      storageWarning = true;
    }
  }

  for (const name of preferenceFields) {
    const field = el(name);
    const value = saved.fields?.[name];
    if (
      typeof value === 'string' &&
      (!field.options || [...field.options].some((option) => option.value === value))
    )
      field.value = value;
  }
  for (const option of el('Effect').options) {
    const value = saved.intensities?.[option.value];
    if (typeof value === 'string' && value !== '' && Number.isFinite(Number(value)))
      intensities.set(option.value, value);
  }
  intensity.value = intensities.get(el('Effect').value) ?? defaultIntensity;

  const openButton = document.getElementById('openMusicPlayer');
  const directorySetting = document.getElementById('musicDirectory');
  const indexButton = document.getElementById('refreshMusicIndex');
  const indexStatus = document.getElementById('musicIndexStatus');
  const windowsMedia = mountWindowsMedia(document, window, dialog, {
    update: updateControls,
    selection: typeof saved.windowsSession === 'string' ? saved.windowsSession : '',
    selectSession: (windowsSession) => save({ windowsSession }),
  });
  const queue = new MusicQueue();
  if (saved.shuffle === true) queue.shuffle(true);
  const t = (text) => window.HlasI18n?.t(text) ?? text;
  let directory = window.HlasSettings.get('musicDirectory');
  let library = saved.library && saved.library.directory === directory ? saved.library : {};
  let graph, current, loadRequest, libraryRequest, loadingFolder, loadedFolder, pendingPosition;
  let metadataProgress;
  let manualOrder = false;
  let descending = saved.descending === true;
  let muted = saved.muted === true;
  let localPlaybackStarted = false;
  let playingWindowsSession;
  let playbackRevision = 0;
  let status = '';
  let statusError = false;
  let indexState, indexTimer, indexRequest;

  const nameOrder = () => createNameComparator(window.HlasI18n?.language);
  const folderTree = mountMusicFolders(window, el('Folder'), el('FolderItem'), {
    filter: el('FolderSearch'),
    results: el('FolderResults'),
    searchStatus: el('FolderSearchStatus'),
    get: (folder, signal) => getLibrary('folders', { folder }, { signal }),
    search: (term, signal) => getLibrary('search', { search: term }, { signal }),
    select: () => {
      library = {};
      saveLibrary();
      void loadLibrary();
    },
    change: () => saveLibrary(),
    translate: t,
    compare: nameOrder,
  });
  folderTree.reset(
    typeof library.folder === 'string' ? library.folder : '',
    Array.isArray(library.expanded) ? library.expanded : undefined,
  );

  function savePreferences() {
    save({
      fields: Object.fromEntries(preferenceFields.map((name) => [name, el(name).value])),
      intensities: Object.fromEntries(intensities),
      descending,
      muted,
      shuffle: !!queue.shuffled,
    });
  }

  function saveLibrary(changes) {
    Object.assign(library, changes, {
      directory,
      folder: folderTree.selected,
      expanded: folderTree.expanded,
    });
    save({ library });
  }

  function saveQueue() {
    saveLibrary({ queue: queue.snapshot(manualOrder) });
  }

  function savePosition() {
    if (loadedFolder !== folderTree.selected) return;
    const position = current ? (pendingPosition ?? audio.currentTime) : 0;
    saveLibrary({ track: current?.id ?? null, position: Number.isFinite(position) ? position : 0 });
  }

  function comparator() {
    const compare = nameOrder();
    const field = el('Sort').value;
    const direction = descending ? -1 : 1;
    return (first, second) =>
      direction *
      (compare(
        first[field] || (field === 'title' ? first.file : ''),
        second[field] || (field === 'title' ? second.file : ''),
      ) ||
        compare(first.file, second.file) ||
        compare(first.id, second.id));
  }

  function showStatus(message = '', error = false) {
    status = message;
    statusError = error;
    el('Status').textContent = t(message);
    el('Status').hidden = !message;
    el('Status').classList.toggle('error', error);
  }

  function icon(button, name, label, title = label) {
    button.querySelector('span').className = 'ph-light ph-' + name;
    button.title = t(title);
    button.setAttribute('aria-label', t(label));
  }

  function updateTime() {
    const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
    const position = current ? (pendingPosition ?? audio.currentTime) : 0;
    const time = clockText(position) + ' / ' + clockText(duration);
    for (const { Seek } of transports) {
      Seek.max = duration;
      Seek.value = position;
      Seek.disabled = !current || !duration;
      Seek.setAttribute('aria-valuetext', time);
    }
    el('Time').textContent = time;
  }

  function isPlaying() {
    return windowsMedia.active
      ? windowsMedia.session?.state === 'Playing'
      : !audio.paused && !audio.ended;
  }

  function updateTransport() {
    const external = windowsMedia.active;
    const session = windowsMedia.session;
    const playing = isPlaying();
    const action = playing ? 'pause' : 'play';
    const repeat = el('Repeat').value === 'queue';
    const disabled = external
      ? {
          Toggle: windowsMedia.busy || !session?.controls[action],
          Stop: windowsMedia.busy || !session?.controls.stop,
          Previous: windowsMedia.busy || !session?.controls.previous,
          Next: windowsMedia.busy || !session?.controls.next,
        }
      : {
          Toggle: !!loadRequest || !queue.items.length,
          Stop: !current,
          Previous: !current || !queue.adjacent(current, -1, repeat),
          Next: !current || !queue.adjacent(current, 1, repeat),
        };
    if (external && playing) playingWindowsSession = session.id;
    else if (!session || session.state === 'Stopped' || session.state === 'Closed')
      playingWindowsSession = undefined;

    compact.hidden = external
      ? !playingWindowsSession || session?.id !== playingWindowsSession
      : !localPlaybackStarted;
    compactControls.Mute.hidden = external;
    compactControls.Volume.hidden = external;
    compactControls.Seek.hidden = external;

    for (const controls of transports) {
      icon(controls.Toggle, action, playing ? 'Pause music' : 'Play music');
      for (const [name, value] of Object.entries(disabled)) controls[name].disabled = value;
      if (external) continue;
      icon(controls.Mute, muted ? 'speaker-slash' : 'speaker-high', 'Mute music');
      controls.Mute.setAttribute('aria-pressed', String(muted));
      controls.Volume.value = el('Volume').value;
    }
  }

  function updateControls() {
    updateTransport();
    const external = windowsMedia.active;
    const session = windowsMedia.session;
    const file = (external ? session?.title : current?.file) || '';
    const path = external ? '' : current?.id || '';
    const tags = external
      ? [session?.artist, session?.album]
      : [current?.title, current?.artist, current?.album, current?.year];
    const metadata = tags.filter(Boolean).join(' · ');
    el('Track').textContent = file;
    el('Track').title = path;
    el('Metadata').textContent = metadata;
    el('Metadata').hidden = !metadata;

    compactTrack.hidden = compact.hidden || !file;
    const label = file ? t('Now playing: {0}').replace('{0}', () => file) : '';
    if (compactTrack.textContent !== label) compactTrack.textContent = label;
    const tooltip = metadata || path || file;
    if (compactTrack.title !== tooltip) compactTrack.title = tooltip;

    if (external) return;
    el('Refresh').disabled = !!loadRequest;
    icon(
      directionButton,
      descending ? 'sort-descending' : 'sort-ascending',
      'Descending sort order',
      descending ? 'Descending' : 'Ascending',
    );
    directionButton.setAttribute('aria-pressed', String(descending));
    el('Shuffle').setAttribute('aria-pressed', String(!!queue.shuffled));
    updateTime();
  }

  function renderTrack(row, track) {
    const summary = row.querySelector('[data-track-summary]');
    summary.textContent = [track.title, track.artist].filter(Boolean).join(' · ');
    summary.hidden = !summary.textContent;
    if (!row.firstElementChild.open) return;
    const tags = row.querySelector('[data-track-tags]');
    let hasMetadata = false;
    for (const field of tags.children) {
      const value = track[field.dataset.tag];
      field.hidden = !value;
      field.lastElementChild.textContent = value || '';
      hasMetadata ||= !!value;
    }
    tags.hidden = !hasMetadata;
    const note = row.querySelector('[data-track-note]');
    note.hidden = hasMetadata;
    note.textContent = t(
      track.scanned ? 'No track metadata available.' : 'Track metadata is loading…',
    );
  }

  function renderQueue(restoreFocus) {
    const query = searchKey(el('Search').value.trim());
    const visible = new Set();
    let cursor = list.firstElementChild;
    for (const [index, track] of queue.items.entries()) {
      if (
        query &&
        ![track.title, track.artist, track.file].some(
          (value) => value && searchKey(value).includes(query),
        )
      )
        continue;
      let row = rows.get(track.id);
      if (!row) {
        row = template.content.firstElementChild.cloneNode(true);
        row.dataset.id = track.id;
        row.querySelector('[data-name]').textContent = track.file;
        if (Array.isArray(library.details) && library.details.includes(track.id))
          row.querySelector('details').open = true;
        rows.set(track.id, row);
        if (track.scanned) renderTrack(row, track);
      }
      const summary = row.querySelector('summary');
      if (track === current) summary.setAttribute('aria-current', 'true');
      else summary.removeAttribute('aria-current');
      row.querySelector('[data-move="-1"]').disabled = index === 0;
      row.querySelector('[data-move="1"]').disabled = index === queue.items.length - 1;
      if (row === cursor) cursor = cursor.nextElementSibling;
      else list.insertBefore(row, cursor);
      visible.add(row);
    }
    for (const row of [...list.children]) if (!visible.has(row)) row.remove();
    const empty = el('QueueStatus');
    empty.hidden = !queue.tracks.length || list.childElementCount > 0;
    empty.textContent = empty.hidden
      ? ''
      : t(queue.items.length ? 'No matching tracks.' : 'The play queue is empty.');
    if (restoreFocus) {
      const row = [...list.children].find((item) => item.dataset.id === restoreFocus);
      (row?.querySelector('[data-track]') || el('Search')).focus();
    }
    updateControls();
  }

  function updateCurrentRow() {
    const previous = list.querySelector('[aria-current]');
    previous?.removeAttribute('aria-current');
    rows.get(current?.id)?.querySelector('summary').setAttribute('aria-current', 'true');
    updateControls();
  }

  function effectOptions() {
    return {
      mode: el('Effect').value,
      background: el('Background').value,
      intensity: Number(intensity.value) / 100,
      rate: Number(el('Rate').value),
    };
  }

  function updateEffect() {
    const options = effectOptions();
    el('EffectSettings').hidden = options.mode === 'none';
    el('AmbientSettings').hidden = options.mode !== 'ambient';
    el('BilateralSettings').hidden = options.mode !== 'bilateral';
    graph?.effects.configure(options);
  }

  function updateVolume() {
    if (graph)
      graph.volume.gain.setTargetAtTime(
        muted ? 0 : Number(el('Volume').value) / 100,
        graph.context.currentTime,
        0.02,
      );
    updateControls();
  }

  function audioGraph() {
    if (graph) return graph;
    const Context = window.AudioContext || window.webkitAudioContext;
    const context = new Context();
    const source = context.createMediaElementSource(audio);
    const volume = context.createGain();
    volume.gain.value = muted ? 0 : Number(el('Volume').value) / 100;
    volume.connect(context.destination);
    const effects = new MusicEffects(context, source, volume);
    effects.configure(effectOptions());
    graph = { context, effects, source, volume, revision: 0 };
    return graph;
  }

  async function getLibrary(route, query, { signal, body } = {}) {
    const url = libraryUrl + route + (query ? '?' + new URLSearchParams(query) : '');
    const headers = { 'X-Local-Token': window.HlasSettings.csrf };
    const response = await window.fetch(url, {
      signal,
      ...(body
        ? {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
        : { headers }),
    });
    if (['search', 'index', 'artist'].includes(route) && response.status === 404)
      throw Error('Restart Mika to use the music index.');
    const result = await response.json();
    if (!response.ok) throw Error(result.error || 'The music directory could not be read.');
    return result;
  }

  function renderIndexStatus() {
    if (!indexButton || !indexStatus) return;
    indexButton.disabled = !directory || !!indexRequest || !!indexState?.running;
    indexStatus.hidden = !indexState;
    const time = indexState?.updated
      ? new Date(indexState.updated * 1000).toLocaleString(window.HlasI18n?.language)
      : '';
    let message = '';
    if (indexState?.error) message = t(indexState.error);
    else if (indexState?.phase === 'names') message = t('Indexing music folders and files…');
    else if (indexState?.phase === 'metadata')
      message = t('Indexing music metadata: {0} of {1}')
        .replace('{0}', indexState.processed)
        .replace('{1}', indexState.total);
    else if (time) message = t('Music index updated: {0}').replace('{0}', time);
    indexStatus.classList.toggle('error', !!indexState?.error);
    if (indexStatus.textContent !== message) indexStatus.textContent = message;
  }

  async function pollIndex(refresh = false) {
    window.clearTimeout(indexTimer);
    if (!directory || (document.hidden && !refresh)) {
      renderIndexStatus();
      return;
    }
    if (indexRequest && !refresh) return;
    indexRequest?.abort();
    const request = (indexRequest = new window.AbortController());
    const { signal } = request;
    renderIndexStatus();
    try {
      await window.HlasSettings.flush();
      if (signal.aborted) return;
      const state = await getLibrary('index', null, { signal, body: refresh ? {} : undefined });
      if (signal.aborted) return;
      const updated = state.updated && state.updated !== indexState?.updated;
      const changed =
        updated || state.phase !== indexState?.phase || state.error !== indexState?.error;
      indexState = state;
      if (changed) folderTree.refreshSearch();
      if (updated && loadedFolder !== undefined && !loadRequest && !metadataProgress)
        void loadMetadata(queue.tracks, loadedFolder, libraryRequest.signal, true);
    } catch (error) {
      if (!signal.aborted) indexState = { error: error.message };
    } finally {
      if (indexRequest === request) {
        indexRequest = undefined;
        renderIndexStatus();
        if (!document.hidden)
          indexTimer = window.setTimeout(pollIndex, indexState?.running ? 1000 : 30000);
      }
    }
  }

  function restorePosition() {
    if (pendingPosition === undefined || !audio.readyState) return;
    const duration = Number.isFinite(audio.duration) ? audio.duration : pendingPosition;
    audio.currentTime = Math.min(pendingPosition, duration);
    pendingPosition = undefined;
  }

  function selectTrack(track, position = 0) {
    if (track === current) return;
    playbackRevision++;
    audio.pause();
    current = track;
    pendingPosition = track && position > 0 ? position : undefined;
    if (track) {
      const query = new URLSearchParams({ id: track.id, signature: track.signature });
      audio.src = libraryUrl + 'audio?' + query;
    } else {
      localPlaybackStarted = false;
      audio.removeAttribute('src');
      audio.load();
    }
    restorePosition();
    updateCurrentRow();
  }

  function renderMetadataProgress() {
    const panel = el('MetadataProgress');
    panel.hidden = !metadataProgress;
    if (!metadataProgress) return;
    const { loaded, total, error } = metadataProgress;
    const label = panel.querySelector('label');
    label.textContent = error
      ? t(error)
      : t('Track metadata: {0} of {1} loaded')
          .replace('{0}', loaded.toLocaleString(window.HlasI18n?.language))
          .replace('{1}', total.toLocaleString(window.HlasI18n?.language));
    const bar = el('MetadataBar');
    bar.max = total;
    bar.value = loaded;
  }

  async function loadMetadata(tracks, folder, signal, refresh = false) {
    const pending = refresh ? tracks : tracks.filter((track) => !track.scanned);
    if (!pending.length) return;
    metadataProgress = { loaded: tracks.length - pending.length, total: tracks.length };
    renderMetadataProgress();
    try {
      for (let offset = 0; offset < pending.length; offset += metadataBatchSize) {
        const batch = pending.slice(offset, offset + metadataBatchSize);
        const request = { signal, body: { folder, files: batch.map(({ file }) => file) } };
        let result;
        do {
          result = await getLibrary('metadata', null, request);
          if (signal.aborted) return;
          if (!result.index || result.index.ready) break;
          if (result.index.error) throw Error(result.index.error);
          await new Promise((resolve) => window.setTimeout(resolve, 1000));
        } while (!signal.aborted);
        if (signal.aborted) return;
        for (const track of batch) {
          const { album, artist, title, year } = result.metadata[track.file] || {};
          Object.assign(track, { album, artist, title, year, scanned: true });
          const row = rows.get(track.id);
          if (row) renderTrack(row, track);
        }
        metadataProgress.loaded += batch.length;
        renderMetadataProgress();
        if (el('Search').value.trim()) renderQueue();
        else if (batch.includes(current)) updateControls();
      }
      metadataProgress = undefined;
    } catch (error) {
      if (signal.aborted) return;
      metadataProgress.error = error.message;
      for (const track of tracks) {
        if (track.scanned) continue;
        track.scanned = true;
        const row = rows.get(track.id);
        if (row) renderTrack(row, track);
      }
    }
    renderMetadataProgress();
    if (el('Sort').value !== 'file' && !manualOrder) {
      queue.order.sort(comparator());
      if (!queue.shuffled) renderQueue();
    }
  }

  function cancelLibraryLoad() {
    libraryRequest?.abort();
    loadRequest = null;
    metadataProgress = undefined;
    renderMetadataProgress();
  }

  function clearLibrary() {
    cancelLibraryLoad();
    loadedFolder = undefined;
    selectTrack(undefined);
    rows.clear();
    queue.reset([], comparator());
  }

  function changeDirectory(path) {
    directory = path;
    indexRequest?.abort();
    indexRequest = undefined;
    indexState = undefined;
    library = {};
    folderTree.reset();
    clearLibrary();
    saveLibrary();
    void pollIndex();
  }

  function loadLibrary({ refresh = false } = {}) {
    const path = window.HlasSettings.get('musicDirectory');
    if (directory !== path) changeDirectory(path);
    const selected = folderTree.selected;
    if (!refresh && loadRequest && !libraryRequest.signal.aborted && loadingFolder === selected)
      return loadRequest;
    if (!refresh && loadedFolder === selected) return Promise.resolve(true);
    const reloading = refresh && loadedFolder === selected;
    if (reloading) cancelLibraryLoad();
    else clearLibrary();
    const { signal } = (libraryRequest = new window.AbortController());
    loadingFolder = selected;
    showStatus('Loading music library…');
    loadRequest = (async () => {
      let tracks;
      try {
        await window.HlasSettings.flush();
        if (signal.aborted) return false;
        const files = getLibrary('tracks', { folder: selected }, { signal });
        if (path && (refresh || !folderTree.started)) void folderTree.refresh();
        ({ tracks } = await files);
        if (signal.aborted) return false;
        loadedFolder = selected;
        const savedQueue = refresh ? null : library.queue;
        manualOrder = Array.isArray(savedQueue?.order);
        if (current) {
          const replacement = tracks.find((track) => track.id === current.id);
          if (replacement) current = replacement;
          else selectTrack(undefined);
        }
        rows.clear();
        queue.reset(tracks, comparator(), current);
        if (savedQueue && typeof savedQueue === 'object') queue.restore(savedQueue);
        if (!reloading) {
          const track = queue.items.find(({ id }) => id === library.track);
          const position = Number.isFinite(library.position) ? library.position : 0;
          selectTrack(track, position);
        }
        saveQueue();
        savePosition();
        showStatus(queue.items.length ? '' : 'This folder contains no MP3 files.');
        return true;
      } catch (error) {
        if (!signal.aborted) showStatus(error.message, true);
        return false;
      } finally {
        if (!signal.aborted) {
          loadRequest = null;
          renderQueue();
          void loadMetadata(queue.tracks, selected, signal);
        }
      }
    })();
    renderQueue();
    return loadRequest;
  }

  async function play(track, valid = () => true) {
    if (!track || !valid()) return false;
    const changed = track !== current;
    selectTrack(track);
    if (changed) saveLibrary({ track: track.id, position: 0 });
    const attempt = ++playbackRevision;
    try {
      const { context } = audioGraph();
      const resume = context.state === 'running' ? Promise.resolve() : context.resume();
      await Promise.all([audio.play(), resume]);
      if (attempt !== playbackRevision) return false;
      if (!valid()) {
        audio.pause();
        return false;
      }
      showStatus();
      return true;
    } catch (error) {
      if (attempt !== playbackRevision) return false;
      localPlaybackStarted = false;
      audio.pause();
      const message =
        error.name === 'NotAllowedError'
          ? 'Open the music player and press Play to allow playback.'
          : 'The MP3 file could not be played.';
      showStatus(message, true);
      throw Error(message);
    } finally {
      updateControls();
    }
  }

  function pause() {
    savePosition();
    playbackRevision++;
    audio.pause();
    updateControls();
    return true;
  }

  function stop() {
    localPlaybackStarted = false;
    pause();
    pendingPosition = undefined;
    if (current) audio.currentTime = 0;
    if (library.track && loadedFolder !== folderTree.selected) saveLibrary({ position: 0 });
    else savePosition();
    updateTime();
    return true;
  }

  async function step(direction, valid) {
    if (library.track && loadedFolder !== folderTree.selected && !(await loadLibrary()))
      throw Error(status);
    return play(queue.adjacent(current, direction, el('Repeat').value === 'queue'), valid);
  }

  const displayFailure = (error) => {
    if (!dialog.open) window.HlasSettings.notify(error.message, true);
  };

  const operations = {
    next: (valid) => step(1, valid),
    pause,
    play: async (valid) => {
      if (
        (!queue.items.length || directory !== window.HlasSettings.get('musicDirectory')) &&
        !(await loadLibrary())
      )
        throw Error(status);
      if (!valid()) return false;
      if (!queue.items.length) throw Error('This folder contains no MP3 files.');
      return play(current || queue.items[0], valid);
    },
    previous: (valid) => step(-1, valid),
    stop,
  };
  const run = (action, valid = () => true) =>
    windowsMedia.active ? windowsMedia.control(action, valid) : operations[action](valid);
  for (const action of Object.keys(operations))
    window.HlasReactions?.registerOperation?.('playback-' + action, ({ valid }) =>
      run(action, valid),
    );

  async function playArtist(name, valid) {
    const revision = playbackRevision;
    await window.HlasSettings.flush();
    if (!valid()) return;
    const path = window.HlasSettings.get('musicDirectory');
    const result = await getLibrary('artist', { name });
    if (
      !valid() ||
      revision !== playbackRevision ||
      path !== window.HlasSettings.get('musicDirectory')
    )
      return;
    if (result.matches?.length) {
      const key = 'Which artist did you mean? {0}';
      const language = window.HlasSettings.get('communicationLanguage');
      const message = (window.HlasI18n?.forLanguage?.(key, language) ?? key).replace('{0}', () =>
        result.matches.join(', '),
      );
      window.dispatchEvent(
        new window.CustomEvent('hlas:read-answer', { detail: { text: message } }),
      );
      window.HlasSettings.notify(t(key).replace('{0}', () => result.matches.join(', ')));
      return;
    }
    if (typeof result.folder !== 'string')
      throw Error(
        result.index.error ||
          (!result.index.ready
            ? 'The music index is being prepared. Results may be incomplete.'
            : 'No matching artist was found in the local music library.'),
      );
    if (directory !== path) changeDirectory(path);
    if (result.folder !== folderTree.selected) {
      const branches = [''];
      for (const part of result.folder.split('/').slice(0, -1))
        branches.push([branches.at(-1), part].filter(Boolean).join('/'));
      library = {};
      folderTree.reset(result.folder, branches);
      saveLibrary();
    }
    if (windowsMedia.active) selectSource(el('LocalTab'));
    if (!(await loadLibrary())) throw Error(status);
    if (!valid()) return;
    if (!result.track) {
      const first = queue.items[0];
      if (!first) throw Error('The play queue is empty.');
      if (first === current) stop();
      await play(first, valid);
      return;
    }
    let track = queue.items.find(({ id }) => id === result.track);
    if (!track && (await loadLibrary({ refresh: true })))
      track = queue.items.find(({ id }) => id === result.track);
    if (!track) throw Error('The requested music file is unavailable.');
    await play(track, valid);
  }

  window.addEventListener('hlas:music-command', (event) => {
    if (event.defaultPrevented) return;
    const match = window.HlasReactions?.matchArtist?.(event.detail.text);
    if (!match) return;
    event.preventDefault();
    event.detail.status = t('Artist playback requested.');
    if (!event.detail.probe)
      window.HlasReactions.request('playback-artist', {
        definition: match.definition,
        operation: ({ valid }) => playArtist(match.name, valid),
      });
  });

  function openPlayer() {
    window.HlasDialogs.show(dialog, openButton);
    if (windowsMedia.active) void windowsMedia.poll();
    else void loadLibrary();
  }

  openButton.addEventListener('click', () => {
    if (window.HlasDialogs.closeFrom(dialog, openButton)) return;
    openPlayer();
    save({ open: true });
  });
  dialog.addEventListener('close', () => save({ open: dialog.open }));
  const localControls = dialog.querySelectorAll('[data-music-local]');
  function showSource() {
    for (const element of localControls) element.hidden = windowsMedia.active;
    updateControls();
    void windowsMedia.poll();
    if (!windowsMedia.active && dialog.open) void loadLibrary();
  }
  const selectSource = window.HlasDialogs.tabs(el('SourceTabs'), () => {
    save({ windows: windowsMedia.active });
    showSource();
  });
  document.getElementById('closeMusicPlayer').addEventListener('click', () => dialog.close());
  directorySetting?.addEventListener('change', () => {
    const path = window.HlasSettings.get('musicDirectory');
    if (directory === path) return;
    changeDirectory(path);
    if (dialog.open && !windowsMedia.active) void loadLibrary();
    else renderQueue();
  });
  indexButton?.addEventListener('click', () => void pollIndex(true));
  el('Refresh').addEventListener('click', () => {
    void pollIndex(true);
    void loadLibrary({ refresh: true });
  });
  document.addEventListener('visibilitychange', () => void pollIndex());
  for (const controls of transports) {
    controls.Toggle.addEventListener('click', () => {
      void Promise.resolve(run(isPlaying() ? 'pause' : 'play')).catch(displayFailure);
    });
    for (const [button, action] of [
      ['Stop', 'stop'],
      ['Next', 'next'],
      ['Previous', 'previous'],
    ])
      controls[button].addEventListener('click', () => {
        void Promise.resolve(run(action)).catch(displayFailure);
      });
    controls.Volume.addEventListener('input', ({ target }) => {
      el('Volume').value = target.value;
      muted = false;
      updateVolume();
      savePreferences();
    });
    controls.Mute.addEventListener('click', () => {
      muted = !muted;
      updateVolume();
      savePreferences();
    });
    controls.Seek.addEventListener('input', ({ target }) => {
      pendingPosition = undefined;
      audio.currentTime = Number(target.value);
      updateTime();
      savePosition();
    });
  }
  el('Effect').addEventListener('input', ({ target }) => {
    intensity.value = intensities.get(target.value) ?? defaultIntensity;
    updateEffect();
    savePreferences();
  });
  intensity.addEventListener('input', () => {
    intensities.set(el('Effect').value, intensity.value);
    updateEffect();
    savePreferences();
  });
  for (const name of ['Background', 'Rate'])
    el(name).addEventListener('input', () => {
      updateEffect();
      savePreferences();
    });
  function sortQueue() {
    manualOrder = false;
    queue.sort(comparator(), current);
    renderQueue();
    savePreferences();
    if (loadedFolder === folderTree.selected) saveQueue();
    else if (library.queue)
      saveLibrary({ queue: { ...library.queue, order: null, shuffled: null } });
  }
  el('Sort').addEventListener('change', sortQueue);
  directionButton.addEventListener('click', () => {
    descending = !descending;
    sortQueue();
  });
  el('Repeat').addEventListener('change', () => {
    updateControls();
    savePreferences();
  });
  el('Shuffle').addEventListener('click', () => {
    queue.shuffle(!queue.shuffled, current);
    renderQueue();
    savePreferences();
    if (loadedFolder === folderTree.selected) saveQueue();
    else if (library.queue) saveLibrary({ queue: { ...library.queue, shuffled: null } });
  });
  el('Search').addEventListener('input', () => {
    renderQueue();
    savePreferences();
  });
  list.addEventListener(
    'toggle',
    ({ target }) => {
      const row = target.closest('[data-id]');
      const track = queue.items.find(({ id }) => id === row?.dataset.id);
      if (!track || rows.get(track.id) !== row) return;
      if (target.open) renderTrack(row, track);
      const details = new Set(Array.isArray(library.details) ? library.details : []);
      if (target.open) details.add(track.id);
      else details.delete(track.id);
      saveLibrary({ details: [...details] });
    },
    true,
  );
  list.addEventListener('click', ({ target }) => {
    const button = target.closest('button');
    if (!button) return;
    const track = queue.items.find((item) => item.id === button.closest('li').dataset.id);
    if (!track) return;
    if (button.hasAttribute('data-track')) {
      void play(track).catch(displayFailure);
    } else if (button.hasAttribute('data-remove')) {
      const replacement = queue.remove(track);
      if (track === current) {
        if (replacement && !audio.paused) void play(replacement).catch(displayFailure);
        else selectTrack(replacement);
      }
      renderQueue(replacement?.id ?? track.id);
      saveQueue();
      savePosition();
    } else {
      manualOrder = true;
      queue.move(track, Number(button.dataset.move));
      renderQueue(track.id);
      saveQueue();
    }
  });
  audio.addEventListener('ended', () => {
    if (!audio.ended) return;
    graph?.effects.setPlaying(false);
    const repeat = el('Repeat').value;
    const track = repeat === 'track' ? current : queue.adjacent(current, 1, repeat === 'queue');
    if (track) {
      if (track === current) audio.currentTime = 0;
      void play(track).catch(displayFailure);
    } else {
      localPlaybackStarted = false;
    }
    updateControls();
  });
  audio.addEventListener('playing', () => {
    localPlaybackStarted = true;
    graph?.effects.setPlaying(true);
    updateControls();
  });
  for (const event of ['pause', 'waiting', 'emptied', 'error'])
    audio.addEventListener(event, () => {
      graph?.effects.setPlaying(false);
      if (event === 'error' && current) {
        localPlaybackStarted = false;
        showStatus('The MP3 file could not be played.', true);
      }
      updateControls();
    });
  audio.addEventListener('seeking', () => {
    if (graph) graph.revision++;
  });
  for (const event of ['timeupdate', 'durationchange']) audio.addEventListener(event, updateTime);
  audio.addEventListener('loadedmetadata', () => {
    restorePosition();
    updateTime();
  });
  window.addEventListener('hlas:stop-all', stop);
  window.addEventListener('hlas:ui-language', () => {
    showStatus(status, statusError);
    renderIndexStatus();
    renderMetadataProgress();
    for (const track of queue.tracks) {
      const row = rows.get(track.id);
      if (row) renderTrack(row, track);
    }
    renderQueue();
  });
  window.addEventListener('pagehide', () => {
    save({ open: dialog.open });
    pause();
  });
  window.HlasMusicPlayer = { createInput: () => new PlayerMusicInput(() => graph, audio) };
  if (saved.windows === true) selectSource(el('WindowsTab'));
  showSource();
  updateEffect();
  renderQueue();
  void pollIndex();
  if (saved.open === true) openPlayer();
}

if (typeof document !== 'undefined') mountMusicPlayer(document, window);
