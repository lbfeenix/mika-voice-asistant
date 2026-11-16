const assert = require('node:assert/strict');
require('../web/lip-sync.js');
const contexts = [];
class AudioContext {
  constructor() {
    this.currentTime = 0;
    this.state = 'running';
    this.created = [];
    contexts.push(this);
  }
  createMediaStreamDestination() {
    return { stream: { getTracks: () => [{ stop() {} }] } };
  }
  createBuffer(channels, length, rate) {
    const data = new Float32Array(length);
    return { duration: length / rate, getChannelData: () => data };
  }
  createBufferSource() {
    const source = {
      connect() {},
      disconnect() {},
      stop() {
        this.stopped = true;
      },
      start(time) {
        this.time = time;
      },
    };
    this.created.push(source);
    return source;
  }
  async resume() {
    this.state = 'running';
  }
  async suspend() {
    this.state = 'suspended';
  }
}
globalThis.AudioContext = AudioContext;
const { Output, Playback, consume, pcm } = require('../web/speech-stream.js');
function wav(samples = 2400) {
  const bytes = new Uint8Array(44 + samples * 2),
    view = new DataView(bytes.buffer),
    tag = (p, s) => {
      for (let i = 0; i < s.length; i++) bytes[p + i] = s.charCodeAt(i);
    };
  tag(0, 'RIFF');
  view.setUint32(4, bytes.length - 8, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 24000, true);
  view.setUint32(28, 48000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, samples * 2, true);
  for (let i = 0; i < samples; i++) view.setInt16(44 + i * 2, 12000, true);
  return Buffer.from(bytes).toString('base64');
}
const packet = { ok: true, event: 'audio', wav: wav() };
const player = {
  paused: true,
  pause() {
    this.paused = true;
  },
  removeAttribute() {},
  async play() {
    this.paused = false;
  },
};
const settle = () => new Promise((resolve) => setImmediate(resolve));
(async () => {
  let ended = 0;
  const playback = new Playback([{ emotion: 'happy', at: 0 }]);
  playback.append(packet);
  playback.start(
    player,
    () => ended++,
    () => assert.fail('Unexpected autoplay failure'),
  );
  playback.append(packet);
  const context = contexts[0];
  assert.equal(context.created.length, 2);
  assert.equal(
    context.created[1].time,
    context.created[0].time + 0.1,
    'Schedule adjacent PCM buffers without a clip-change gap',
  );
  context.currentTime = context.created[0].time + 0.04;
  assert.ok(
    playback.frame().clip.frames.some((value) => value > 0),
    'Lip sync uses the active streamed PCM block',
  );
  assert.equal(playback.frame().playing, true);
  playback.pause();
  assert.equal(context.state, 'suspended');
  playback.resume();
  assert.equal(context.state, 'running');
  const full = await playback.blob().arrayBuffer();
  assert.equal(pcm(new Uint8Array(full)).data.length, 9600);
  playback.complete();
  assert.equal(context.created.length, 3, 'Add silence only after the complete sentence');
  const endSilence = context.created[2];
  assert.equal(endSilence.time, context.created[1].time + 0.1);
  assert.equal(endSilence.buffer.duration, 0.125, 'Keep a short silent tail before advancing');
  assert.ok(endSilence.buffer.getChannelData(0).every((sample) => sample === 0));
  playback.complete();
  assert.equal(context.created.length, 3, 'Do not add the silent tail twice');
  assert.equal(ended, 0, 'Wait for actual audio playback after network completion');
  context.created[0].onended();
  assert.equal(ended, 0);
  context.created[1].onended();
  assert.equal(ended, 0, 'Keep the output active until the silent tail finishes');
  assert.notEqual(player.srcObject, null);
  endSilence.onended();
  assert.equal(ended, 1);
  assert.equal(player.srcObject, null);
  const cancelled = new Playback();
  cancelled.append(packet);
  cancelled.start(
    player,
    () => assert.fail('Cancelled stream ended normally'),
    () => {},
  );
  cancelled.stop();
  assert.equal(cancelled.closed, true);
  assert.equal(cancelled.frame(), null);
  new Playback().stop();
  const output = new Output(),
    first = new Playback();
  first.appendBytes(Buffer.from(wav(), 'base64'));
  first.complete();
  first.start(
    player,
    () => {},
    () => {},
    output,
  );
  const sharedStream = player.srcObject;
  first.context.created.at(-2).onended();
  first.context.created.at(-1).onended();
  assert.equal(
    player.srcObject,
    sharedStream,
    'Keep the output attached while waiting for the next segment',
  );
  assert.equal(player.paused, false, 'Do not pause the media device between segments');
  const second = new Playback();
  second.append(packet);
  second.complete();
  second.start(
    player,
    () => {},
    () => {},
    output,
  );
  assert.equal(player.srcObject, sharedStream, 'Reuse one output stream across speech segments');
  second.context.created.at(-2).onended();
  second.context.created.at(-1).onended();
  output.stop();
  assert.equal(player.srcObject, null);
  assert.equal(player.paused, true);

  assert.throws(() => new Playback().append({ wav: btoa('invalid') }), /invalid audio/);
  let controller;
  const response = {
      body: new ReadableStream({
        start(value) {
          controller = value;
        },
      }),
    },
    events = [];
  const consumePromise = consume(response, (value) => events.push(value.event));
  const encoded = JSON.stringify(packet) + '\n';
  controller.enqueue(new TextEncoder().encode(encoded.slice(0, 18)));
  await settle();
  assert.deepEqual(events, []);
  controller.enqueue(new TextEncoder().encode(encoded.slice(18)));
  await settle();
  assert.deepEqual(events, ['audio'], 'Deliver the first block before the response is complete');
  controller.enqueue(new TextEncoder().encode('{"ok":true,"event":"done"}\n'));
  controller.close();
  await consumePromise;
  assert.deepEqual(events, ['audio', 'done']);
  await assert.rejects(
    consume(
      {
        body: new ReadableStream({
          start(value) {
            value.close();
          },
        }),
      },
      () => {},
    ),
    /ended unexpectedly/,
  );
  await assert.rejects(
    consume(
      {
        body: new ReadableStream({
          start(value) {
            value.enqueue(new TextEncoder().encode('{"ok":false,"error":"GPU failed"}\n'));
            value.close();
          },
        }),
      },
      () => {},
    ),
    /GPU failed/,
  );
  const abort = new AbortController();
  const waiting = consume({ body: new ReadableStream() }, () => {}, abort.signal);
  abort.abort();
  await assert.rejects(waiting, (error) => error.name === 'AbortError');
  console.log(
    'OK: early PCM delivery, continuous scheduling, pause/resume, lip envelope, WAV export, cancellation and truncated/error streams.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
