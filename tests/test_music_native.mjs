import assert from 'node:assert/strict';
import { NativeMusicInput } from '../web/music-native.mjs';
import { MusicSources } from '../web/music-sources.mjs';

const settle = async () => {
  for (let i = 0; i < 4; i++) await new Promise((resolve) => setImmediate(resolve));
};
function fixture() {
  let serial = 0;
  const requests = [],
    timers = new Map();
  let deliver;
  const frame = {
    sequence: 1,
    time: 0.1,
    rms: 0.2,
    sampleRate: 48000,
    spectrum: new Array(1024).fill(-30),
  };
  const env = {
    HlasSettings: { csrf: 'local-token' },
    crypto: { randomUUID: () => `native-session-${++serial}` },
    AbortController,
    setTimeout: (callback) => {
      timers.set(++serial, callback);
      return serial;
    },
    clearTimeout: (id) => timers.delete(id),
    async fetch(url, options) {
      requests.push({ url, ...options });
      if (url.endsWith('/stream')) {
        let first = true;
        return {
          ok: true,
          body: {
            getReader: () => ({
              async read() {
                if (first) first = false;
                else
                  await new Promise((resolve, reject) => {
                    deliver = resolve;
                    options.signal.addEventListener('abort', () => reject(Error('Aborted')), {
                      once: true,
                    });
                  });
                const packet = await env.response('/frame').json();
                return {
                  value: new TextEncoder().encode(JSON.stringify(packet) + '\n'),
                  done: false,
                };
              },
              async cancel() {},
              releaseLock() {},
            }),
          },
        };
      }
      return env.response(url, options);
    },
    response(url) {
      return {
        ok: true,
        json: async () =>
          url.endsWith('/frame')
            ? { frame: env.frame }
            : url.endsWith('/sources')
              ? { sources: [] }
              : {},
      };
    },
  };
  env.frame = frame;
  const tick = async () => {
    deliver?.();
    await settle();
  };
  return { env, requests, timers, tick, input: new NativeMusicInput(env) };
}
{
  const { input, env, requests, timers, tick } = fixture();
  assert.equal(input.sample(), null);
  assert.equal(input.running, false);
  await input.catalog();
  assert.equal(requests.length, 1, 'Listing sources does not start capture');
  assert.equal(await input.start('windows-loopback', { outputId: '47' }), true);
  await settle();
  assert.equal(input.running, true);
  const request = requests.find((item) => item.url.endsWith('/start')),
    body = JSON.parse(request.body);
  assert.deepEqual(body, {
    session: 'native-session-1',
    source: 'windows-loopback',
    deviceId: '47',
  });
  assert.ok(requests.every((item) => item.headers['X-Local-Token'] === 'local-token'));
  assert.equal(
    requests.find((item) => item.url.endsWith('/stream')).headers['X-Music-Session'],
    body.session,
  );
  assert.equal(input.sample().rms, 0.2);
  assert.equal(input.sample(), null, 'Each frame is consumed once');
  await tick();
  assert.equal(input.sample(), null, 'Repeated server sequences must not be analysed twice');
  env.frame = {
    ...env.frame,
    sequence: 2,
    time: 0.15,
    rms: 0,
    spectrum: new Array(1024).fill(-120),
  };
  await tick();
  assert.equal(input.sample().silent, true);
  input.stop();
  await settle();
  assert.equal(input.running, false);
  assert.equal(timers.size, 0);
  assert.equal(request.signal.aborted, true);
  const stop = requests.find((item) => item.url.endsWith('/stop'));
  assert.equal(stop.keepalive, true);
  assert.equal(JSON.parse(stop.body).session, body.session);
}
{
  const { input, env, requests, tick } = fixture();
  await input.start('windows-loopback');
  await settle();
  input.sample();
  const times = [];
  input.session.analysis.updateFeatures = (rms, spectrum, rate, time) => {
    times.push(time);
    return { time, onset: time === 0.2 };
  };
  env.response = () => ({
    ok: true,
    json: async () => ({
      frames: [2, 3, 4].map((sequence) => ({ ...env.frame, sequence, time: sequence / 10 })),
      dropped: 1,
    }),
  });
  await tick();
  assert.deepEqual(times, [0.2, 0.3, 0.4], 'Every queued frame reaches analysis in order');
  const state = input.sample();
  assert.equal(state.time, 0.4);
  assert.equal(state.onset, true);
  assert.equal(state.droppedFrames, 1);
  assert.equal(input.session.sequence, 4);
  env.response = () => ({ ok: true, json: async () => ({ frames: [], dropped: 0 }) });
  await tick();
  assert.equal(input.sample(), null);
  assert.equal(
    requests.filter((item) => item.url.endsWith('/stream')).length,
    1,
    'Frames share one HTTP connection',
  );
  assert.equal(
    requests.some((item) => item.url.endsWith('/frame')),
    false,
    'No frame polling requests',
  );
  input.stop();
  await settle();
}
{
  const { input, env, requests } = fixture();
  let resolve;
  const original = env.response;
  env.response = (url) =>
    url.endsWith('/start')
      ? new Promise((done) => {
          resolve = done;
        })
      : original(url);
  const starting = input.start('windows-loopback');
  input.stop();
  resolve({ ok: true, json: async () => ({}) });
  assert.equal(await starting, false);
  assert.equal(input.running, false);
  assert.equal(requests.filter((item) => item.url.endsWith('/frame')).length, 0);
  assert.ok(requests.find((item) => item.url.endsWith('/stop')));
}
{
  const { input, env } = fixture();
  const original = env.fetch;
  let stream;
  env.fetch = async (url, options) =>
    url.endsWith('/stream')
      ? {
          ok: true,
          body: new ReadableStream({
            start(controller) {
              stream = controller;
            },
          }),
        }
      : original(url, options);
  await input.start('windows-loopback');
  await settle();
  const packet = JSON.stringify({ frames: [env.frame], dropped: 0 }) + '\n';
  stream.enqueue(new TextEncoder().encode(packet.slice(0, 17)));
  await settle();
  assert.equal(input.sample(), null, 'Partial JSON waits for the next chunk');
  stream.enqueue(
    new TextEncoder().encode(packet.slice(17) + JSON.stringify({ frames: [], dropped: 0 }) + '\n'),
  );
  await settle();
  assert.equal(input.sample().rms, 0.2, 'Split and combined NDJSON packets are decoded');
  stream.close();
  await settle();
  assert.throws(() => input.sample(), /ended/);
  input.stop();
}
{
  const { input, env } = fixture();
  env.response = () => ({ ok: false, json: async () => ({ error: 'Native source is busy' }) });
  await assert.rejects(input.start('windows-loopback'), /busy/);
  assert.equal(input.running, false);
}
{
  const { input, env } = fixture();
  const original = env.response;
  env.response = (url) =>
    url.endsWith('/frame')
      ? { ok: false, json: async () => ({ error: 'Output disconnected' }) }
      : original(url);
  await input.start('windows-loopback');
  await settle();
  assert.throws(() => input.sample(), /disconnected/);
  input.stop();
}
{
  const sources = new MusicSources({});
  let selected;
  const adapter = (label) => ({
    running: false,
    start(source, options) {
      selected = { label, source, options };
      this.running = true;
      return Promise.resolve(true);
    },
    stop() {
      this.running = false;
    },
    sample() {
      return { rms: 0.1 };
    },
  });
  sources.browser = adapter('browser');
  sources.native = adapter('native');
  await sources.start('microphone', { deviceId: 'mic' });
  assert.equal(selected.label, 'browser');
  await sources.start('windows-loopback', { outputId: 'headphones' });
  assert.equal(selected.label, 'native');
  assert.equal(sources.browser.running, false);
  assert.equal(sources.running, true);
  assert.equal(sources.sample().rms, 0.1);
  await sources.start('future-linux-monitor', { outputId: 'sink-monitor' });
  assert.equal(selected.source, 'future-linux-monitor');
  assert.equal(selected.label, 'native');
  sources.stop();
  assert.equal(sources.running, false);
  assert.equal(sources.sample(), null);
}
console.log(
  'OK: native audio API, ownership, single-use features, streaming, late cancellation, failures and extensible source routing.',
);
