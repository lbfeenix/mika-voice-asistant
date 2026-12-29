import assert from 'node:assert/strict';
import { MusicInput } from '../web/music-input.mjs';
import { MusicSources } from '../web/music-sources.mjs';

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
};
class Track extends EventTarget {
  constructor(kind) {
    super();
    this.kind = kind;
    this.readyState = 'live';
    this.stops = 0;
  }
  stop() {
    this.readyState = 'ended';
    this.stops++;
  }
  end() {
    this.readyState = 'ended';
    this.dispatchEvent(new Event('ended'));
  }
}
function stream(kinds = ['audio']) {
  const tracks = kinds.map((kind) => new Track(kind));
  return {
    getTracks: () => tracks,
    getAudioTracks: () => tracks.filter((track) => track.kind === 'audio'),
  };
}
function fixture() {
  const contexts = [],
    requests = [];
  const environment = {
    navigator: {
      mediaDevices: {
        getUserMedia: async (options) => {
          requests.push(['microphone', options]);
          return stream();
        },
        getDisplayMedia: async (options) => {
          requests.push(['shared', options]);
          return stream(['audio', 'video']);
        },
      },
    },
  };
  class Context {
    constructor() {
      this.state = 'suspended';
      this.currentTime = 0;
      this.sampleRate = 48000;
      this.nodes = [];
      this.destination = {};
      contexts.push(this);
    }
    async resume() {
      this.state = 'running';
    }
    async close() {
      this.state = 'closed';
    }
    node() {
      const node = {
        connections: [],
        disconnects: 0,
        connect(target) {
          this.connections.push(target);
        },
        disconnect() {
          this.disconnects++;
        },
      };
      this.nodes.push(node);
      return node;
    }
    createMediaStreamSource(value) {
      this.stream = value;
      return this.node();
    }
    createAnalyser() {
      return Object.assign(this.node(), {
        frequencyBinCount: 1024,
        getFloatTimeDomainData: (array) => array.fill(0),
        getFloatFrequencyData: (array) => array.fill(-Infinity),
      });
    }
    createGain() {
      return Object.assign(this.node(), { gain: { value: 1 } });
    }
  }
  environment.AudioContext = Context;
  return { environment, contexts, requests, input: new MusicInput(environment) };
}
{
  const { environment, requests } = fixture();
  const context = new environment.AudioContext();
  await context.resume();
  const destination = context.node();
  const output = {
    context,
    connections: new Set([destination]),
    connect(node) {
      this.connections.add(node);
    },
    disconnect(node) {
      assert.ok(this.connections.delete(node));
    },
  };
  environment.HlasHeadset = { windowsOutput: { node: output, id: '39' } };
  const sources = new MusicSources(environment);
  assert.equal(await sources.start('windows-loopback', { outputId: '' }), true);
  assert.equal(sources.sample().silent, true);
  assert.equal(output.connections.size, 2);
  sources.stop();
  assert.deepEqual([...output.connections], [destination]);
  assert.equal(context.state, 'running');
  assert.equal(requests.length, 0);
  await sources.start('windows-loopback', { outputId: '39' });
  await context.close();
  assert.equal(sources.running, false);
  sources.stop();
  sources.native.start = (source, options) => options.outputId;
  assert.equal(await sources.start('windows-loopback', { outputId: '41' }), '41');
}
{
  const { environment, requests, input } = fixture();
  const borrowed = stream();
  environment.HlasHeadset = { microphone: new Track('audio'), getUserMedia: async () => borrowed };
  assert.equal(await input.start('microphone', { deviceId: 'offline-pc-mic' }), true);
  assert.equal(requests.length, 0);
  input.stop();
  assert.equal(borrowed.getAudioTracks()[0].stops, 1);
  assert.equal(environment.HlasHeadset.microphone.readyState, 'live');
}
{
  const { environment, requests, input } = fixture();
  const context = new environment.AudioContext();
  await context.resume();
  const player = context.node();
  input.attachPlayer(context, player);
  assert.equal(requests.length, 0);
  assert.equal(input.sample().silent, true);
  assert.deepEqual(player.connections[0].connections, [context.destination]);
  input.stop();
  assert.equal(player.disconnects, 1);
  assert.equal(context.state, 'running');
}
{
  const { input, contexts, requests } = fixture();
  assert.equal(input.sample(), null);
  assert.equal(await input.start('microphone', { deviceId: 'music-device' }), true);
  assert.equal(input.running, true);
  assert.deepEqual(requests[0], [
    'microphone',
    {
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        deviceId: { exact: 'music-device' },
      },
      video: false,
    },
  ]);
  const context = contexts[0],
    [source, analyser, mute] = context.nodes;
  assert.equal(mute.gain.value, 0, 'Captured audio must not feed back into speakers');
  assert.deepEqual(source.connections, [analyser]);
  assert.deepEqual(analyser.connections, [mute]);
  assert.deepEqual(mute.connections, [context.destination]);
  assert.equal(input.sample().silent, true);
  assert.equal(input.sample(), null, 'Do not analyse the same audio timestamp twice');
  context.currentTime = 0.02;
  assert.ok(input.sample());
  context.state = 'suspended';
  assert.equal(input.sample(), null);
  context.state = 'running';
  input.stop();
  input.stop();
  assert.equal(input.running, false);
  assert.equal(input.sample(), null);
  assert.equal(context.state, 'closed');
  assert.equal(context.stream.getTracks()[0].stops, 1);
  assert.ok(context.nodes.every((node) => node.disconnects === 1));
}
for (const endedKind of ['audio', 'video']) {
  const { input, contexts, requests } = fixture();
  await input.start('shared');
  assert.deepEqual(requests[0], ['shared', { video: true, audio: true, systemAudio: 'include' }]);
  const context = contexts[0];
  context.stream
    .getTracks()
    .find((track) => track.kind === endedKind)
    .end();
  assert.equal(input.running, false);
  assert.equal(context.state, 'closed');
  assert.ok(context.stream.getTracks().every((track) => track.stops === 1));
}
for (const failure of ['denied', 'no-audio', 'resume', 'graph']) {
  const { input, contexts, environment } = fixture();
  let captured;
  environment.navigator.mediaDevices.getDisplayMedia = async () => {
    if (failure === 'denied') throw Error('Permission denied.');
    captured = stream(failure === 'no-audio' ? ['video'] : ['audio', 'video']);
    return captured;
  };
  if (failure === 'resume')
    environment.AudioContext.prototype.resume = async () => {
      throw Error('Resume failed.');
    };
  if (failure === 'graph')
    environment.AudioContext.prototype.createAnalyser = () => {
      throw Error('Graph failed.');
    };
  await assert.rejects(input.start('shared'), (error) => {
    assert.match(error.message, /denied|share audio|Resume failed|Graph failed/);
    if (failure === 'no-audio') assert.match(error.message, /Chrome or Edge.*Firefox/);
    return true;
  });
  assert.equal(input.running, false);
  assert.equal(contexts[0].state, 'closed');
  assert.ok(!captured || captured.getTracks().every((track) => track.stops === 1));
}
{
  const { input, contexts, environment } = fixture(),
    pending = deferred(),
    late = stream(['audio', 'video']);
  environment.navigator.mediaDevices.getDisplayMedia = () => pending.promise;
  const starting = input.start('shared');
  input.stop();
  pending.resolve(late);
  assert.equal(await starting, false);
  assert.ok(
    late.getTracks().every((track) => track.stops === 1),
    'A cancelled picker must release late streams',
  );
  assert.equal(contexts[0].state, 'closed');
  assert.equal(input.running, false);
}
{
  const { input, contexts, environment } = fixture(),
    pending = deferred(),
    late = stream(['audio', 'video']);
  environment.navigator.mediaDevices.getDisplayMedia = () => pending.promise;
  const first = input.start('shared');
  await input.start('microphone');
  pending.resolve(late);
  assert.equal(await first, false);
  assert.equal(input.running, true);
  assert.equal(contexts[0].state, 'closed');
  assert.equal(contexts[1].state, 'running');
  assert.ok(late.getTracks().every((track) => track.stops === 1));
  input.stop();
}
{
  const { input, contexts, environment } = fixture(),
    pending = deferred(),
    captured = stream(['audio', 'video']);
  environment.AudioContext.prototype.resume = function () {
    this.state = 'running';
    return pending.promise;
  };
  environment.navigator.mediaDevices.getDisplayMedia = async () => captured;
  const starting = input.start('shared');
  await Promise.resolve();
  input.stop();
  pending.resolve();
  assert.equal(await starting, false);
  assert.equal(contexts[0].state, 'closed');
  assert.ok(
    captured.getTracks().every((track) => track.stops === 1),
    'Cancellation during resume releases tracks exactly once',
  );
}
{
  const { input, contexts, environment } = fixture(),
    pending = deferred(),
    captured = stream(['audio', 'video']);
  environment.AudioContext.prototype.resume = function () {
    this.state = 'running';
    return pending.promise;
  };
  environment.navigator.mediaDevices.getDisplayMedia = async () => captured;
  const starting = input.start('shared');
  await Promise.resolve();
  captured.getTracks()[1].end();
  pending.resolve();
  await assert.rejects(starting, /source ended/);
  assert.equal(contexts[0].state, 'closed');
  assert.equal(input.running, false);
  assert.ok(captured.getTracks().every((track) => track.stops === 1));
}
{
  const { input, environment } = fixture();
  await assert.rejects(input.start('invalid'), /Unknown/);
  delete environment.navigator.mediaDevices.getDisplayMedia;
  await assert.rejects(input.start('shared'), /unavailable/);
}
console.log(
  'OK: explicit music capture, muted graph, source cleanup, denied permissions and capture cancellation races.',
);
