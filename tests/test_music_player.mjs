import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import readPageHtml from './page-fixture.cjs';
import { mountMusicPlayer } from '../web/music-player.mjs';
import { MusicQueue } from '../web/music-queue.mjs';
import { MusicSources } from '../web/music-sources.mjs';

const tracks = [
  { id: 'B.mp3', file: 'B.mp3', title: 'Second', artist: 'Liška', signature: 'second' },
  { id: 'deep/A.mp3', file: 'A.mp3', title: 'First', signature: 'first' },
];
const queue = new MusicQueue();
const byFile = (a, b) => a.file.localeCompare(b.file);
queue.reset(tracks, byFile);
assert.deepEqual(queue.items, [tracks[1], tracks[0]]);
queue.shuffle(true, tracks[0], () => 0.9);
assert.equal(queue.adjacent(tracks[0], 1), tracks[1]);
assert.equal(queue.adjacent(tracks[1], 1, true), tracks[0]);
queue.shuffle(false);
queue.move(tracks[0], -1);
assert.deepEqual(queue.items, tracks);
assert.equal(queue.remove(tracks[0]), tracks[1]);
assert.equal(queue.tracks.length, 2);

const { window } = new JSDOM(readPageHtml(), {
  url: 'http://localhost/',
  runScripts: 'outside-only',
  pretendToBeVisual: true,
});
const { document } = window;
readPageHtml.loadDialogs(window);
const el = (name) => document.getElementById('musicPlayer' + name);
const audio = el('Audio');
const operations = new Map();
let directory = 'test-music';
let paused = true;
let ended = false;
let gain;
const external = [
  {
    id: 'media-a',
    app: 'Browser',
    title: 'SoundCloud track',
    artist: 'External artist',
    state: 'Playing',
    controls: { next: true, pause: true, previous: true, stop: true },
  },
  {
    id: 'media-b',
    app: 'Browser',
    title: 'YouTube Music track',
    state: 'Paused',
    controls: { play: true },
  },
];
let sessions = external;
const mediaRequests = [];
const indexRequests = [];
let indexResponse = { ready: true, running: false };
const artistRequests = [];
let artistResponse = { folder: 'deep/nested', index: { ready: true } };
const foldersRequested = [];
const folderSearches = [];
let searchAvailable = true;
const metadataRequests = [];
const childTracks = Array.from({ length: 25 }, (_, index) => {
  const file = 'Child ' + (index + 1) + '.mp3';
  return { id: 'deep/' + file, file, signature: 'child' };
});
let nestedTracks = [{ id: 'deep/nested/Nested.mp3', file: 'Nested.mp3', signature: 'nested' }];
const mediaEvent = (name) => audio.dispatchEvent(new window.Event(name));
const dispatch = (name, value, event = 'change') => {
  el(name).value = value;
  el(name).dispatchEvent(new window.Event(event, { bubbles: true }));
};
const settle = () => new Promise((resolve) => setImmediate(resolve));
Object.defineProperties(audio, {
  paused: { get: () => paused },
  ended: { get: () => ended },
  duration: { value: 120 },
  readyState: { value: 4 },
  currentSrc: { get: () => audio.src },
});
audio.play = async () => {
  paused = false;
  mediaEvent('playing');
};
audio.pause = () => {
  paused = true;
  mediaEvent('pause');
};
audio.load = () => {};
class AudioNode {
  gain = { value: 1, setTargetAtTime: (value) => (this.gain.value = value) };
  connect(node) {
    return node;
  }
  disconnect() {}
}
window.AudioContext = class {
  state = 'running';
  currentTime = 1;
  sampleRate = 48000;
  destination = new AudioNode();
  createGain() {
    const node = new AudioNode();
    gain ??= node.gain;
    return node;
  }
  createMediaElementSource() {
    return new AudioNode();
  }
  createChannelSplitter() {
    return new AudioNode();
  }
  createChannelMerger() {
    return new AudioNode();
  }
  createOscillator() {
    const oscillator = new AudioNode();
    return Object.assign(oscillator, { frequency: oscillator.gain, start() {}, stop() {} });
  }
  createAnalyser() {
    return Object.assign(new AudioNode(), {
      fftSize: 2048,
      frequencyBinCount: 1024,
      getFloatTimeDomainData: (array) => array.fill(0.1),
      getFloatFrequencyData: (array) => array.fill(-30),
    });
  }
};
window.HlasSettings = { get: () => directory, csrf: 'test', flush: async () => {}, notify() {} };
let artistAction;
window.HlasReactions = {
  registerOperation: (event, handler) => operations.set(event, handler),
  matchArtist: (text) =>
    text === 'Přehraj mi něco od Mika Oldfielda'
      ? { definition: { event: 'playback-artist' }, name: 'Mika Oldfielda' }
      : null,
  request(event, { operation }) {
    assert.equal(event, 'playback-artist');
    artistAction = operation({ valid: () => true });
  },
};
window.fetch = async (path, { headers, body, signal }) => {
  assert.equal(headers['X-Local-Token'], 'test');
  if (path === '/api/music/windows-media') {
    if (body) mediaRequests.push(JSON.parse(body));
    return { ok: true, json: async () => (body ? { ok: true } : { sessions }) };
  }
  const { pathname, searchParams } = new URL(path, window.location.href);
  const folder = searchParams.get('folder');
  const byFolder = {
    '': tracks.map(({ file, signature }) => ({ id: file, file, signature })),
    deep: childTracks,
    'deep/nested': nestedTracks.map((track) => ({ ...track })),
  };
  let data;
  if (pathname.endsWith('/index')) {
    indexRequests.push(body ? 'refresh' : 'status');
    data = indexResponse;
  } else if (pathname.endsWith('/artist')) {
    artistRequests.push(searchParams.get('name'));
    data = artistResponse;
  } else if (pathname.endsWith('/metadata')) {
    const request = JSON.parse(body);
    data = await new Promise((resolve) => metadataRequests.push({ ...request, signal, resolve }));
  } else if (pathname.endsWith('/folders') || pathname.endsWith('/search')) {
    const folders = {
      '': [
        { id: '_later', name: '_later' },
        { id: 'deep', name: 'deep' },
        { id: 'A hits', name: 'A hits' },
        { id: '2 hits', name: '2 hits' },
        { id: '_hits', name: '_hits' },
      ],
      deep: [
        { id: 'deep/nested', name: 'nested' },
        { id: 'deep/other', name: 'other' },
      ],
    };
    if (pathname.endsWith('/search')) {
      const term = searchParams.get('search');
      folderSearches.push({ term, signal });
      if (!searchAvailable) return { ok: false, status: 404 };
      data = {
        name: 'Root',
        folders: Object.values(folders)
          .flat()
          .filter(
            ({ id, name }) =>
              name.toLowerCase().includes(term) ||
              byFolder[id]?.some(({ file }) => file.toLowerCase().includes(term)),
          ),
      };
    } else {
      foldersRequested.push(folder);
      data = { name: 'Root', folders: folders[folder] || [] };
    }
  } else {
    data = { tracks: byFolder[folder] };
  }
  return { ok: true, json: async () => data };
};
mountMusicPlayer(document, window);
const op = (event) => operations.get('playback-' + event)({ valid: () => true });
const compact = el('Compact');
const compactTrack = el('CompactTrack');
const compactControl = (name) => compact.querySelector(`[data-music-control="${name}"]`);
const compactSeek = compactControl('Seek');
assert.equal(compact.closest('#companionTools')?.id, 'companionTools');
assert.equal(compact.hidden, true);
assert.equal(compactTrack.hidden, true);
assert.equal(compactTrack.nextElementSibling, compact);
assert.equal(compactControl('Next').nextElementSibling, compactSeek);
assert.equal(compactSeek.disabled, true);

await op('play');
assert.equal(el('Track').textContent, 'A.mp3');
assert.equal(audio.paused, false);
assert.equal(compact.hidden, false);
assert.equal(compactTrack.hidden, false);
assert.equal(compactTrack.textContent, 'Now playing: A.mp3');
assert.equal(compactTrack.title, el('Track').title);
assert.equal(compactTrack.title, 'A.mp3');
assert.equal(compactControl('Toggle').getAttribute('aria-label'), 'Pause music');
assert.equal(compactControl('Previous').disabled, true);
assert.deepEqual(
  [...el('Queue').querySelectorAll('[data-name]')].map((node) => node.textContent),
  ['A.mp3', 'B.mp3'],
);
assert.equal(el('MetadataProgress').hidden, false);
assert.equal(el('MetadataBar').value, 0);
assert.equal(el('MetadataBar').max, 2);
const sortDirection = el('Direction');
assert.equal(el('Sort').closest('label').previousElementSibling, el('Refresh'));
assert.equal(el('Refresh').textContent.trim(), '');
assert.ok(el('Refresh').firstElementChild.classList.contains('ph-arrow-clockwise'));
assert.equal(el('Shuffle').previousElementSibling, sortDirection);
sortDirection.click();
assert.equal(sortDirection.getAttribute('aria-pressed'), 'true');
assert.ok(sortDirection.firstElementChild.classList.contains('ph-sort-descending'));
assert.equal(el('Queue').firstElementChild.dataset.id, 'B.mp3');
sortDirection.click();
assert.equal(sortDirection.getAttribute('aria-pressed'), 'false');
assert.ok(sortDirection.firstElementChild.classList.contains('ph-sort-ascending'));
assert.equal(el('Queue').firstElementChild.dataset.id, 'A.mp3');
const originalRow = el('Queue').firstElementChild;
originalRow.querySelector('details').open = true;
metadataRequests[0].resolve({
  metadata: { 'A.mp3': { title: 'First' }, 'B.mp3': { title: 'Second', artist: 'Liška' } },
});
await settle();
assert.equal(el('MetadataProgress').hidden, true);
assert.equal(compactTrack.title, el('Metadata').textContent);
assert.equal(compactTrack.title, 'First');
assert.equal(el('Queue').firstElementChild, originalRow);
assert.equal(originalRow.querySelector('details').open, true);
const sources = new MusicSources(window);
assert.equal(await sources.start('local-player', {}), true);
assert.ok(sources.sample()?.rms > 0);
sources.stop();
assert.equal(audio.paused, false);
dispatch('Volume', '42', 'input');
assert.equal(compactControl('Volume').value, '42');
compactControl('Mute').click();
assert.equal(gain.value, 0);
assert.equal(el('Mute').getAttribute('aria-pressed'), 'true');
el('Mute').click();
assert.equal(gain.value, 0.42);
const compactVolume = compactControl('Volume');
compactVolume.value = '58';
compactVolume.dispatchEvent(new window.Event('input'));
assert.equal(el('Volume').value, '58');
assert.equal(gain.value, 0.58);

dispatch('Seek', '23', 'input');
assert.equal(compactSeek.disabled, false);
assert.equal(compactSeek.max, '120');
assert.equal(compactSeek.value, '23');
await op('pause');
assert.equal(audio.currentTime, 23);
assert.equal(compact.hidden, false);
assert.equal(compactControl('Toggle').getAttribute('aria-label'), 'Play music');
await op('play');
assert.equal(audio.currentTime, 23);
await op('next');
assert.equal(el('Metadata').textContent, 'Second · Liška');
assert.equal(compactTrack.textContent, 'Now playing: B.mp3');
assert.equal(compactTrack.title, 'Second · Liška');
await op('previous');
assert.equal(el('Track').textContent, 'A.mp3');
await op('stop');
assert.equal(audio.currentTime, 0);
assert.equal(audio.paused, true);
assert.equal(compact.hidden, true);
assert.equal(compactTrack.hidden, true);

document.getElementById('openMusicPlayer').click();
assert.equal(el('Dialog').open, true);
dispatch('Search', 'liska', 'input');
assert.equal(el('Queue').children.length, 1);
el('Queue').querySelector('[data-track]').click();
await settle();
assert.equal(el('Track').textContent, 'B.mp3');
assert.equal(el('Queue').querySelector('summary').getAttribute('aria-current'), 'true');
document.getElementById('closeMusicPlayer').click();
assert.equal(audio.paused, false);
assert.equal(compact.hidden, false);
audio.currentTime = 27.5;
mediaEvent('timeupdate');
assert.equal(compactSeek.value, '27.5');
assert.equal(compactSeek.getAttribute('aria-valuetext'), '0:27 / 2:00');
compactSeek.value = '31.25';
compactSeek.dispatchEvent(new window.Event('input'));
assert.equal(audio.currentTime, 31.25);
assert.equal(el('Seek').value, '31.25');
compactControl('Toggle').click();
assert.equal(audio.paused, true);
assert.equal(compactSeek.value, '31.25');
assert.equal(compact.hidden, false);
compactControl('Toggle').click();
await settle();
assert.equal(audio.paused, false);
compactControl('Previous').click();
await settle();
assert.equal(el('Track').textContent, 'A.mp3');
compactControl('Next').click();
await settle();
assert.equal(el('Track').textContent, 'B.mp3');
ended = true;
paused = true;
mediaEvent('ended');
assert.equal(compact.hidden, true);
ended = false;
await op('play');
compactControl('Stop').click();
assert.equal(audio.paused, true);
assert.equal(compact.hidden, true);
dispatch('Search', '', 'input');
assert.deepEqual(foldersRequested, ['']);
const folderButton = (id, action, container = 'Folder') =>
  el(container).querySelector(`[data-folder="${id}"] > div:first-child [data-${action}-folder]`);
const resultButton = (id, action = 'select') => folderButton(id, action, 'FolderResults');
assert.equal(folderButton('_later', 'select').textContent.trim(), '_later');
const rootFolders = (container) =>
  [...el(container).querySelector('[data-folder-children]').children].map(
    (row) => row.dataset.folder,
  );
assert.deepEqual(rootFolders('Folder'), ['_hits', '_later', '2 hits', 'A hits', 'deep']);
dispatch('FolderSearch', 'hits', 'input');
await delay(275);
assert.deepEqual(rootFolders('FolderResults'), ['_hits', '2 hits', 'A hits']);
searchAvailable = false;
dispatch('FolderSearch', 'nested', 'input');
await delay(275);
assert.equal(el('FolderResults').children.length, 0);
assert.equal(el('FolderSearchStatus').textContent, 'Restart Mika to use the music index.');
searchAvailable = true;
folderSearches.length = 0;
dispatch('FolderSearch', 'missing', 'input');
dispatch('FolderSearch', ' nested ', 'input');
await delay(275);
assert.deepEqual(
  folderSearches.map(({ term }) => term),
  ['nested'],
);
assert.deepEqual(foldersRequested, ['']);
assert.equal(el('Folder').hidden, true);
assert.equal(resultButton('').textContent.trim(), 'Root');
assert.equal(resultButton('deep').textContent.trim(), 'deep');
assert.equal(resultButton('deep/nested').textContent.trim(), 'nested');
assert.ok(el('FolderResults').querySelector('[data-folder="deep"] [data-folder="deep/nested"]'));
assert.equal(resultButton('', 'expand').getAttribute('aria-expanded'), 'true');
assert.equal(resultButton('deep', 'expand').getAttribute('aria-expanded'), 'true');
assert.equal(resultButton('deep/nested').closest('[data-subfolders]').hidden, false);
assert.equal(resultButton('deep/nested', 'expand').getAttribute('aria-expanded'), 'false');
assert.equal(resultButton('deep/other'), null);
dispatch('FolderSearch', 'deep', 'input');
await delay(275);
assert.ok(resultButton('deep'));
assert.equal(resultButton('deep/nested'), null);
dispatch('FolderSearch', 'missing', 'input');
assert.equal(folderSearches[1].signal.aborted, true);
await delay(275);
assert.equal(el('FolderResults').children.length, 0);
assert.equal(el('FolderSearchStatus').textContent, '');
dispatch('FolderSearch', '', 'input');
assert.equal(el('Folder').hidden, false);
assert.equal(el('FolderResults').hidden, true);
assert.equal(folderButton('deep/nested', 'select'), null);
folderButton('deep', 'expand').click();
await settle();
assert.deepEqual(foldersRequested, ['', 'deep']);
assert.equal(folderButton('deep/nested', 'select').textContent.trim(), 'nested');
folderButton('deep', 'select').click();
await settle();
assert.equal(el('Queue').children.length, 25);
assert.equal(el('MetadataBar').value, 0);
assert.equal(el('MetadataBar').max, 25);
assert.equal(metadataRequests[1].files.length, 24);
metadataRequests[1].resolve({ metadata: { 'Child 1.mp3': { title: 'Loaded' } } });
await settle();
assert.equal(el('MetadataBar').value, 24);
assert.equal(metadataRequests[2].files.length, 1);
folderButton('deep', 'expand').click();
dispatch('FolderSearch', 'nested.mp3', 'input');
await delay(275);
resultButton('deep/nested').click();
await settle();
assert.equal(resultButton('deep/nested').getAttribute('aria-current'), 'true');
dispatch('FolderSearch', '', 'input');
await settle();
assert.equal(folderButton('deep', 'expand').getAttribute('aria-expanded'), 'true');
assert.equal(folderButton('deep/nested', 'select').getAttribute('aria-current'), 'true');
assert.equal(el('Queue').children.length, 1);
assert.equal(el('Queue').firstElementChild.dataset.id, 'deep/nested/Nested.mp3');
assert.equal(metadataRequests[2].signal.aborted, true);
metadataRequests[2].resolve({ metadata: { 'Child 25.mp3': { title: 'Stale' } } });
await settle();
assert.equal(el('MetadataBar').value, 0);
assert.equal(el('MetadataBar').max, 1);
assert.equal(audio.paused, true);

el('Queue').querySelector('[data-track]').click();
await settle();
dispatch('Seek', '11', 'input');
nestedTracks.push({ id: 'deep/nested/Added.mp3', file: 'Added.mp3', signature: 'added' });
el('Refresh').click();
await settle();
assert.equal(el('Queue').children.length, 2);
assert.equal(el('Track').textContent, 'Nested.mp3');
assert.equal(audio.paused, false);
assert.equal(audio.currentTime, 11);
el('Queue').querySelector('[data-remove]').click();
assert.equal(el('Queue').children.length, 1);
el('Refresh').click();
await settle();
assert.equal(el('Queue').children.length, 2);
assert.equal(
  el('Queue').querySelector('[aria-current]').closest('li').dataset.id,
  'deep/nested/Nested.mp3',
);
assert.equal(audio.paused, false);

directory = '';
document.getElementById('musicDirectory').dispatchEvent(new window.Event('change'));
assert.equal(el('Queue').children.length, 0);
assert.equal(el('Toggle').disabled, true);

document.getElementById('openMusicPlayer').click();
assert.equal(el('LocalTab').getAttribute('aria-selected'), 'true');
el('LocalTab').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight' }));
await settle();
const selector = document.getElementById('windowsMediaSession');
const serviceButton = document.getElementById('openWindowsMusicService');
const services = document.getElementById(serviceButton.getAttribute('popovertarget'));
assert.equal(serviceButton.previousElementSibling.contains(selector), true);
assert.equal(services.getAttribute('popover'), 'auto');
const serviceLinks = [...services.querySelectorAll('a')];
assert.deepEqual(
  serviceLinks.map((link) => link.href),
  [
    'https://music.apple.com/',
    'https://soundcloud.com/',
    'https://open.spotify.com/',
    'https://www.youtube.com/',
    'https://music.youtube.com/',
  ],
);
assert.ok(
  serviceLinks.every((link) => link.target === '_blank' && link.relList.contains('noopener')),
);
assert.equal(selector.options.length, 3);
assert.equal(el('WindowsTab').getAttribute('aria-selected'), 'true');
assert.equal(document.activeElement, el('WindowsTab'));
assert.equal(el('LocalPanel').hidden, true);
assert.equal(selector.closest('[role="tabpanel"]').hidden, false);
assert.equal(el('Volume').closest('[data-music-local]').hidden, true);
assert.equal(el('Seek').closest('[data-music-local]').hidden, true);
assert.equal(el('Toggle').disabled, true);
await assert.rejects(() => op('play'), /Select a Windows player/);
selector.value = 'media-b';
selector.dispatchEvent(new window.Event('change'));
assert.equal(el('Track').textContent, 'YouTube Music track');
assert.equal(el('Next').disabled, true);
await op('play');
assert.deepEqual(mediaRequests, [{ id: 'media-b', action: 'play' }]);
assert.equal(audio.paused, true);
selector.value = 'media-a';
selector.dispatchEvent(new window.Event('change'));
assert.equal(el('Next').disabled, false);
document.getElementById('closeMusicPlayer').click();
assert.equal(el('Dialog').open, false);
assert.equal(compact.hidden, false);
assert.equal(compactControl('Volume').hidden, true);
assert.equal(compactControl('Mute').hidden, true);
assert.equal(compactSeek.hidden, true);
compactControl('Next').click();
await settle();
assert.deepEqual(mediaRequests.at(-1), { id: 'media-a', action: 'next' });
compactControl('Previous').click();
await settle();
assert.deepEqual(mediaRequests.at(-1), { id: 'media-a', action: 'previous' });

sessions = [{ ...external[0], title: 'The next SoundCloud track' }, external[1]];
document.dispatchEvent(new window.Event('visibilitychange'));
await settle();
assert.equal(selector.value, 'media-a');
assert.equal(el('Track').textContent, 'The next SoundCloud track');
assert.equal(compactTrack.textContent, 'Now playing: The next SoundCloud track');
assert.equal(compactTrack.title, 'External artist');
assert.equal(compact.hidden, false);

compactControl('Toggle').click();
await settle();
assert.deepEqual(mediaRequests.at(-1), { id: 'media-a', action: 'pause' });
sessions = [{ ...external[0], state: 'Paused', controls: { play: true } }, external[1]];
document.dispatchEvent(new window.Event('visibilitychange'));
await settle();
assert.equal(compact.hidden, false);
assert.equal(compactControl('Toggle').getAttribute('aria-label'), 'Play music');
compactControl('Toggle').click();
await settle();
assert.deepEqual(mediaRequests.at(-1), { id: 'media-a', action: 'play' });

sessions = external;
document.dispatchEvent(new window.Event('visibilitychange'));
await settle();
compactControl('Stop').click();
await settle();
assert.deepEqual(mediaRequests.at(-1), { id: 'media-a', action: 'stop' });
assert.equal(audio.paused, true);

sessions = [external[1]];
document.dispatchEvent(new window.Event('visibilitychange'));
await settle();
assert.equal(selector.value, '');
assert.equal(el('Toggle').disabled, true);
assert.equal(compact.hidden, true);
await assert.rejects(() => op('play'), /Select a Windows player/);
assert.equal(mediaRequests.length, 6);
document.getElementById('openMusicPlayer').click();
el('LocalTab').click();
await settle();
assert.equal(el('LocalPanel').hidden, false);
assert.equal(selector.closest('[role="tabpanel"]').hidden, true);
assert.equal(el('Volume').closest('[data-music-local]').hidden, false);
assert.equal(el('Seek').closest('[data-music-local]').hidden, false);
assert.equal(compactSeek.hidden, false);

directory = 'test-music';
document.getElementById('musicDirectory').dispatchEvent(new window.Event('change'));
await settle();
folderButton('deep', 'expand').click();
await settle();
folderButton('deep', 'select').click();
await settle();
dispatch('Volume', '0', 'input');
el('Mute').click();
dispatch('Background', 'noise', 'input');
dispatch('Effect', 'ambient', 'input');
dispatch('Intensity', '63', 'input');
dispatch('Effect', 'bilateral', 'input');
dispatch('Intensity', '0', 'input');
dispatch('Rate', '1.2', 'input');
dispatch('Repeat', 'queue');
dispatch('Sort', 'title');
sortDirection.click();
el('Shuffle').click();
el('Queue').querySelector('[data-move="1"]').click();
el('Queue').querySelector('[data-remove]').click();
const queueIds = (root) => [...root.children].map((row) => row.dataset.id);
const expectedOrder = queueIds(el('Queue'));
const selectedRow = el('Queue').firstElementChild;
selectedRow.querySelector('details').open = true;
selectedRow.querySelector('details').dispatchEvent(new window.Event('toggle'));
selectedRow.querySelector('[data-track]').click();
await settle();
assert.equal(audio.paused, false);
audio.currentTime = 31.25;
dispatch('Search', 'Child', 'input');
window.dispatchEvent(new window.Event('pagehide'));

function reloadPlayer(storage) {
  const { window: fresh } = new JSDOM(readPageHtml(), {
    url: window.location.href,
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  for (const [key, value] of Object.entries(storage)) fresh.localStorage.setItem(key, value);
  readPageHtml.loadDialogs(fresh);
  fresh.HlasSettings = window.HlasSettings;
  fresh.fetch = window.fetch;
  const field = (name) => fresh.document.getElementById('musicPlayer' + name);
  const media = field('Audio');
  let metadataReady = false;
  Object.defineProperties(media, {
    readyState: { get: () => (metadataReady ? 1 : 0) },
    duration: { get: () => (metadataReady ? 120 : NaN) },
  });
  media.pause = () => {};
  media.load = () => {};
  media.play = () => assert.fail('Restoring state must not start playback');
  mountMusicPlayer(fresh.document, fresh);
  return {
    fresh,
    field,
    media,
    loadMetadata() {
      metadataReady = true;
      media.dispatchEvent(new fresh.Event('loadedmetadata'));
    },
  };
}

const restored = reloadPlayer(window.localStorage);
await settle();
const field = restored.field;
assert.equal(field('Dialog').open, true);
assert.equal(field('Folder').querySelector('[aria-current]').textContent.trim(), 'deep');
assert.equal(
  field('Folder').querySelector('[data-folder="deep"] button').getAttribute('aria-expanded'),
  'true',
);
assert.deepEqual(queueIds(field('Queue')), expectedOrder);
assert.equal(field('Queue').firstElementChild.querySelector('details').open, true);
assert.equal(
  field('Queue').firstElementChild.querySelector('summary').getAttribute('aria-current'),
  'true',
);
assert.equal(field('Shuffle').getAttribute('aria-pressed'), 'true');
assert.equal(field('Direction').getAttribute('aria-pressed'), 'true');
assert.equal(field('Mute').getAttribute('aria-pressed'), 'true');
for (const [name, value] of Object.entries({
  Background: 'noise',
  Effect: 'bilateral',
  Intensity: '0',
  Rate: '1.2',
  Repeat: 'queue',
  Search: 'Child',
  Sort: 'title',
  Volume: '0',
}))
  assert.equal(field(name).value, value);
assert.equal(restored.media.currentTime, 0);
restored.loadMetadata();
assert.equal(restored.media.currentTime, 31.25);
field('Effect').value = 'ambient';
field('Effect').dispatchEvent(new restored.fresh.Event('input'));
assert.equal(field('Intensity').value, '63');

sessions = external;
field('WindowsTab').click();
await settle();
const restoredSelector = restored.fresh.document.getElementById('windowsMediaSession');
restoredSelector.value = 'media-b';
restoredSelector.dispatchEvent(new restored.fresh.Event('change'));
const windowsRestored = reloadPlayer(restored.fresh.localStorage);
await settle();
assert.equal(windowsRestored.field('WindowsTab').getAttribute('aria-selected'), 'true');
assert.equal(windowsRestored.fresh.document.getElementById('windowsMediaSession').value, 'media-b');
assert.equal(mediaRequests.length, 6);
const artistCommand = (probe) =>
  new window.CustomEvent('hlas:music-command', {
    cancelable: true,
    detail: { text: 'Přehraj mi něco od Mika Oldfielda', probe },
  });
assert.equal(window.dispatchEvent(artistCommand(true)), false);
assert.deepEqual(artistRequests, []);
el('Shuffle').click();
sortDirection.click();
dispatch('Sort', 'file');
dispatch('Search', '', 'input');
assert.equal(window.dispatchEvent(artistCommand(false)), false);
await artistAction;
assert.deepEqual(artistRequests, ['Mika Oldfielda']);
assert.equal(el('Folder').querySelector('[aria-current]').textContent.trim(), 'nested');
assert.deepEqual(queueIds(el('Queue')), ['deep/nested/Added.mp3', 'deep/nested/Nested.mp3']);
assert.equal(el('Track').textContent, 'Added.mp3');
assert.equal(audio.paused, false);
audio.currentTime = 20;
window.dispatchEvent(artistCommand(false));
await artistAction;
assert.equal(audio.currentTime, 0);
ended = true;
paused = true;
mediaEvent('ended');
ended = false;
await settle();
assert.equal(el('Track').textContent, 'Nested.mp3');
assert.equal(audio.paused, false);
artistResponse = { ...artistResponse, track: 'deep/nested/Nested.mp3' };
window.dispatchEvent(artistCommand(false));
await artistAction;
assert.equal(el('Track').textContent, 'Nested.mp3');
assert.equal(audio.paused, false);
document.getElementById('refreshMusicIndex').click();
await settle();
assert.equal(indexRequests.at(-1), 'refresh');
indexResponse = { ready: true, running: true, phase: 'metadata', processed: 24, total: 25 };
document.getElementById('refreshMusicIndex').click();
await settle();
assert.equal(document.getElementById('refreshMusicIndex').disabled, true);
assert.equal(
  document.getElementById('musicIndexStatus').textContent,
  'Indexing music metadata: 24 of 25',
);
windowsRestored.fresh.close();
restored.fresh.close();
window.close();
console.log(
  'OK: local MP3 queue, Windows session selection, independent analysis and reload without autoplay.',
);
