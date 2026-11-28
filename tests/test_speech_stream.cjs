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
  createConstantSource() {
    return {
      offset: { value: 1 },
      connect() {},
      disconnect() {},
      start() {},
      stop() {},
    };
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
const { Output, Playback, consume, pcm, unlock } = require('../web/speech-stream.js');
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
  await settle();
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
  await settle();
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
  await settle();
  assert.equal(player.srcObject, sharedStream, 'Reuse one output stream across speech segments');
  second.context.created.at(-2).onended();
  second.context.created.at(-1).onended();
  output.stop();
  assert.equal(player.srcObject, null);
  assert.equal(player.paused, true);

  let allowPlayback;
  const delayedPlayer = {
    ...player,
    play() {
      this.paused = false;
      return new Promise((resolve) => {
        allowPlayback = resolve;
      });
    },
  };
  const delayed = new Playback();
  delayed.append(packet);
  let delayedEnded = 0;
  delayed.start(
    delayedPlayer,
    () => delayedEnded++,
    () => {},
  );
  const delayedContext = delayed.context;
  const beforeDelayed = delayedContext.created.length;
  await settle();
  delayed.append(packet);
  delayed.complete();
  delayedContext.currentTime += 60;
  assert.equal(delayedContext.created.length, beforeDelayed, 'Retain PCM while play is pending');
  assert.equal(delayedEnded, 0, 'Network completion must not finish unplayed speech');
  allowPlayback();
  await settle();
  const delayedSources = delayedContext.created.slice(beforeDelayed);
  assert.equal(delayedSources.length, 3, 'Play all buffered audio and the final silence');
  assert.equal(delayedSources[0].time, delayedContext.currentTime + 0.08);
  assert.equal(delayedSources[1].time, delayedSources[0].time + 0.1);
  delayedSources.forEach((source) => source.onended());
  assert.equal(delayedEnded, 1);

  const buffered = new Playback([], 3);
  const beforeBuffered = context.created.length;
  const largePacket = { ...packet, wav: wav(24000) };
  buffered.append(largePacket);
  buffered.start(
    player,
    () => {},
    () => assert.fail('Unexpected autoplay failure'),
  );
  await settle();
  for (let second = 1; second <= 4; second += 1) {
    context.currentTime += 1.3;
    buffered.append(largePacket);
    if (second === 1) assert.equal(context.created.length, beforeBuffered);
  }
  const bufferedSources = context.created.slice(beforeBuffered);
  assert.equal(bufferedSources.length, 5);
  for (let i = 1; i < bufferedSources.length; i += 1) {
    assert.equal(bufferedSources[i].time, bufferedSources[i - 1].time + 1);
  }
  buffered.stop();

  const shortStream = new Playback([], 3);
  const beforeShort = context.created.length;
  shortStream.append(packet);
  shortStream.start(
    player,
    () => {},
    () => assert.fail('Unexpected autoplay failure'),
  );
  await settle();
  assert.equal(context.created.length, beforeShort);
  shortStream.complete();
  assert.equal(context.created.length, beforeShort + 2, 'Play short speech at network completion');
  shortStream.stop();

  let allowAudio = false,
    startedAudio = 0;
  const blockedPlayer = {
    ...player,
    async play() {
      if (!allowAudio) throw new Error('Autoplay blocked');
      this.paused = false;
    },
  };
  const blocked = new Playback();
  blocked.append(packet);
  let blockedCount = 0;
  blocked.start(
    blockedPlayer,
    () => {},
    () => blockedCount++,
    null,
    () => startedAudio++,
  );
  blocked.complete();
  const beforeBlocked = blocked.context.created.length;
  await settle();
  assert.equal(blockedCount, 1);
  assert.equal(startedAudio, 0, 'Do not start a greeting animation while audio is blocked');
  assert.equal(blocked.context.created.length, beforeBlocked, 'Blocked playback consumes no PCM');
  blocked.context.currentTime += 30;
  allowAudio = true;
  unlock();
  await settle();
  assert.equal(startedAudio, 1, 'A click resumes the queued greeting without a question');
  unlock();
  await settle();
  assert.equal(startedAudio, 1, 'Repeated clicks do not restart speech or its animation');
  assert.equal(blocked.context.created[beforeBlocked].time, blocked.context.currentTime + 0.08);
  blocked.stop();

  const suspended = new Playback();
  suspended.append(packet);
  const suspendedContext = contexts[0];
  const normalResume = suspendedContext.resume;
  suspendedContext.state = 'suspended';
  suspendedContext.resume = () => new Promise(() => {});
  const beforeSuspended = suspendedContext.created.length;
  suspended.start(
    player,
    () => {},
    () => {},
  );
  suspended.complete();
  await settle();
  assert.equal(
    suspendedContext.created.length,
    beforeSuspended,
    'Wait for the AudioContext even after the media element accepts play',
  );
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(
    player.paused,
    false,
    'Do not cancel a slow AudioContext resume by pausing its player',
  );
  suspendedContext.resume = normalResume;
  suspended.resume(true);
  await settle();
  assert.equal(suspendedContext.created.length, beforeSuspended + 2);
  suspended.stop();

  const stopped = new Playback();
  delayedPlayer.paused = true;
  stopped.append(packet);
  stopped.start(
    delayedPlayer,
    () => assert.fail('Stopped playback ended'),
    () => {},
  );
  const beforeStopped = stopped.context.created.length;
  stopped.stop();
  allowPlayback();
  await settle();
  assert.equal(stopped.context.created.length, beforeStopped, 'Ignore late playback after stop');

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
