const readPageHtml = require('./page-fixture.cjs');
// Real unified view and recording controller; synthetic microphone and STT only.
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  { JSDOM } = require('jsdom');
const dom = new JSDOM(readPageHtml(), {
  url: 'http://localhost:8765/conversation',
  runScripts: 'outside-only',
});
const w = dom.window,
  el = (id) => w.document.getElementById(id),
  requests = [],
  downloads = [];
let released = 0,
  transcriptions = 0,
  meterReads = 0,
  meterVisible = false;
const meterFrames = new Map();
let availableDevices = [],
  deviceChange;
const connection = () => ({ connect() {} });
Object.defineProperty(w.navigator, 'mediaDevices', {
  value: {
    async getUserMedia() {
      return {
        getTracks: () => [
          {
            stop() {
              released++;
            },
          },
        ],
        getAudioTracks: () => [{ label: 'Test microphone' }],
      };
    },
    async enumerateDevices() {
      return availableDevices;
    },
    addEventListener(name, listener) {
      if (name === 'devicechange') deviceChange = listener;
    },
  },
});
w.AudioContext = class {
  constructor() {
    this.sampleRate = 16000;
    this.state = 'running';
    this.audioWorklet = { async addModule() {} };
  }
  async resume() {}
  async close() {
    this.state = 'closed';
  }
  createMediaStreamSource() {
    return connection();
  }
  createAnalyser() {
    return {
      ...connection(),
      fftSize: 2048,
      getFloatTimeDomainData(samples) {
        meterReads++;
        samples.fill(0.1);
      },
    };
  }
  createGain() {
    return { ...connection(), gain: { value: 1 } };
  }
};
w.AudioWorkletNode = class {
  constructor() {
    this.port = {
      postMessage: (message) => {
        if (message === 'stop')
          Promise.resolve().then(() =>
            this.port.onmessage({ data: { blocks: [new Float32Array(16000).fill(0.1)] } }),
          );
      },
    };
  }
  connect() {}
};
w.OfflineAudioContext = class {
  createBuffer() {
    return { copyToChannel() {} };
  }
  createBufferSource() {
    return { ...connection(), start() {} };
  }
  async startRendering() {
    return { getChannelData: () => new Float32Array(16000).fill(0.1) };
  }
};
w.requestAnimationFrame = (callback) => {
  meterFrames.set(1, callback);
  return 1;
};
w.cancelAnimationFrame = (id) => meterFrames.delete(id);
w.setInterval = () => 1;
w.clearInterval = () => {};
w.HTMLMediaElement.prototype.pause = function () {};
w.HTMLAnchorElement.prototype.click = function () {
  downloads.push({ href: this.href, name: this.download });
};
let serial = 0;
w.URL.createObjectURL = () => `blob:test-${++serial}`;
w.URL.revokeObjectURL = () => {};
w.HlasSettings = {
  updateBrand() {},
  restoreSelect() {},
  async beforeSend() {},
  outputVisible: () => meterVisible,
};
w.fetch = async (path, options = {}) => {
  requests.push({ path, options });
  if (path.startsWith('/api/transcribe?')) {
    transcriptions++;
    return { ok: true, json: async () => ({ job_id: 'test-job' }) };
  }
  const result =
    path === '/api/app'
      ? { csrf: 'test' }
      : path === '/api/status'
        ? {
            job_id: 'test-job',
            phase: 'done',
            message: 'Done.',
            result: {
              model: el('model').value,
              device: el('device').value,
              vad: el('vad').checked,
              text: 'Hello world',
              transcribe_seconds: 0.2,
              load_seconds: 0.1,
              rtf: 0.2,
            },
          }
        : {};
  return { ok: true, json: async () => result };
};
(async () => {
  w.eval(fs.readFileSync('web/conversation.js', 'utf8'));
  w.eval(fs.readFileSync('web/microphone-indicator.js', 'utf8'));
  w.eval(fs.readFileSync('web/app.js', 'utf8'));
  await new Promise((resolve) => setImmediate(resolve));
  const microphoneState = () => el('startConversation').dataset.state;
  assert.equal(microphoneState(), 'unavailable', 'No input devices means no microphone');
  availableDevices = [{ kind: 'audioinput', deviceId: 'test-mic', label: 'Test microphone' }];
  await deviceChange();
  assert.equal(el('microphone').value, '');
  assert.equal(microphoneState(), 'off', 'The system default is a valid microphone selection');
  el('microphone').selectedIndex = -1;
  el('microphone').dispatchEvent(new w.Event('change'));
  assert.equal(microphoneState(), 'unavailable', 'An empty selection is unavailable');
  el('microphone').value = 'test-mic';
  el('microphone').dispatchEvent(new w.Event('change'));
  assert.equal(microphoneState(), 'off');
  availableDevices = [];
  await deviceChange();
  assert.equal(microphoneState(), 'unavailable', 'Removing all microphones updates the indicator');
  availableDevices = [{ kind: 'audioinput', deviceId: 'test-mic', label: 'Test microphone' }];
  await deviceChange();
  assert.ok(el('record').closest('#conversationSettings'));
  assert.ok(el('transcribe').closest('#recognitionComparison'));
  await el('connect').onclick();
  assert.equal(meterReads, 0, 'Hidden idle microphone does not sample diagnostic audio');
  assert.equal(meterFrames.size, 0, 'Hidden idle meter does not schedule frames');
  meterVisible = true;
  w.dispatchEvent(new w.Event('hlas:settings-visibility'));
  assert.equal(meterReads, 1, 'Opening settings resumes the manual meter');
  meterVisible = false;
  const meterFrame = meterFrames.get(1);
  meterFrames.clear();
  meterFrame();
  assert.equal(meterReads, 1);
  assert.equal(meterFrames.size, 0, 'Closing settings stops the idle meter loop');
  await el('record').onclick();
  assert.ok(meterReads > 1, 'Recording retains audio-quality statistics while hidden');
  assert.equal(
    el('continuousListen').disabled,
    true,
    'Manual recording retains its listening lock',
  );
  await el('stop').onclick();
  assert.equal(released, 1, 'The microphone is released after recording');
  assert.equal(el('playback').hidden, false);
  assert.equal(el('download').hidden, false);
  assert.equal(el('transcribe').disabled, false);
  assert.match(el('audioInfo').textContent, /1.0 s/);
  el('reference').value = 'Hello world';
  await el('transcribe').onclick();
  el('model').value = 'large-v3';
  el('device').value = 'cpu';
  el('vad').checked = true;
  await el('transcribe').onclick();
  assert.equal(transcriptions, 2);
  const sent = requests.filter((request) => request.path.startsWith('/api/transcribe?'));
  assert.equal(
    sent[0].options.body,
    sent[1].options.body,
    'Comparison reuses the same recorded WAV',
  );
  assert.match(sent[1].path, /model=large-v3&device=cpu&vad=true/);
  assert.equal(el('results').querySelectorAll('.result').length, 2);
  assert.match(el('results').textContent, /0 %/);
  assert.match(el('results').textContent, /RTF/);
  el('export').click();
  assert.equal(downloads.length, 1);
  assert.match(downloads[0].name, /\.json$/);
  el('autoTranscribe').checked = true;
  await el('record').onclick();
  el('stopConversation').click();
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(released, 2, 'Stop all also finishes manual recording and releases its microphone');
  assert.equal(
    transcriptions,
    2,
    'Stop all must not trigger automatic transcription or submission',
  );
  assert.equal(
    el('recordingStatus').textContent,
    el('status').textContent,
    'Recording feedback remains visible in the microphone test',
  );
  assert.equal(
    el('results').querySelectorAll('.result').length,
    0,
    'A new recording resets the comparison',
  );
  w.dispatchEvent(
    new w.CustomEvent('hlas:listener-result', {
      detail: {
        result: {
          model: 'turbo',
          device: 'cuda',
          vad: true,
          text: '',
          raw_text: 'Miko, ukloň se.',
          rejected: true,
        },
        blob: new w.Blob(['test'], { type: 'audio/wav' }),
        duration: 2,
        id: 'listener-rejected',
        device: 'Test microphone',
      },
    }),
  );
  assert.equal(el('results').querySelector('.transcript').textContent, 'Miko, ukloň se.');
  assert.match(el('results').querySelector('.error').textContent, /not sent/);
  assert.equal(el('playback').hidden, false, 'Rejected audio can be replayed');
  assert.equal(el('download').hidden, false, 'Rejected audio can be downloaded');
  assert.equal(el('status').textContent, 'Transcription complete.');
  console.log(
    'OK: unified settings recording, microphone release, WAV playback/download, repeated STT comparison, WER and JSON export.',
  );
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => dom.window.close());
