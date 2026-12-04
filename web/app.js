'use strict';
const $ = (id) => document.getElementById(id);
let stream, context, source, analyser, recorder, sink, animation, timer;
let updateMeter = null;
const outputVisible = () => window.HlasSettings?.outputVisible?.('levelText') ?? true;
const renderOutput = (id, render) =>
  window.HlasSettings?.renderOutput ? window.HlasSettings.renderOutput(id, render) : render();
window.addEventListener('hlas:settings-visibility', () => {
  if (outputVisible() && updateMeter && !animation) updateMeter();
});
let recording = false,
  busy = false,
  preparing = false,
  connected = false;
let started = 0,
  wav = null,
  audioUrl = null,
  results = [];
let audioStats = {},
  frozenStats = {},
  recordedDevice = '',
  recordingId = 0;
let listenerActive = false;
let microphoneDevices = null;
let deviceListRequest = 0;
let refreshingMicrophones = false;
function reportMicrophoneAvailability(available) {
  if (available === undefined) {
    if (microphoneDevices === null) return;
    const selected = $('microphone');
    available =
      selected.selectedIndex >= 0 &&
      microphoneDevices.some((device) => !selected.value || device.deviceId === selected.value);
  }
  window.dispatchEvent(new CustomEvent('hlas:microphone-availability', { detail: { available } }));
}
let currentTranscriptId = null;
const status = (text, kind = '') => {
  for (const id of ['status', 'recordingStatus']) {
    $(id).textContent = text;
    $(id).className = kind;
  }
};
let recognitionPreparation = null,
  recognitionPreparationKey = '',
  recognitionRevision = 0,
  recognitionDeferred = false,
  manualTranscription = null;
const recognitionEnabled = () => $('recognitionEnabled').checked;
async function prepareRecognition() {
  if (!recognitionEnabled() || window.HlasResources?.active) return;
  const model = $('model').value,
    device = $('device').value,
    key = model + ':' + device;
  if (recognitionPreparation && recognitionPreparationKey === key) return recognitionPreparation;
  const revision = ++recognitionRevision;
  recognitionPreparationKey = key;
  recognitionPreparation = prepareRecognitionOperation(model, device, revision);
  try {
    return await recognitionPreparation;
  } finally {
    if (revision === recognitionRevision) recognitionPreparation = null;
  }
}
async function prepareRecognitionOperation(model, device, revision) {
  const current = () =>
    revision === recognitionRevision && recognitionEnabled() && !window.HlasResources?.active;
  const report = (phase) => {
    if (current()) window.HlasVoiceReadiness?.set('recognition', phase);
  };
  report('loading');
  try {
    await window.HlasSettings?.beforeSend?.();
    if (!current()) return;
    const response = await fetch('/api/app');
    if (!response.ok) throw new Error('Server unavailable.');
    const app = await response.json();
    if (!current()) return;
    const prepared = await fetch('/api/recognition/prepare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Local-Token': app.csrf },
      body: JSON.stringify({ model, device }),
    });
    if (!prepared.ok) throw new Error('Speech recognition preparation failed.');
    const deadline = Date.now() + 600000;
    while (current()) {
      const response = await fetch(
        '/api/recognition/status?' + new URLSearchParams({ model, device }),
      );
      if (!response.ok) throw new Error('Speech recognition status is unavailable.');
      const result = await response.json();
      if (result.phase !== 'loading') {
        report(
          model === 'elevenlabs' && result.phase === 'unavailable' ? 'keyRequired' : result.phase,
        );
        return result.phase;
      }
      if (Date.now() >= deadline) throw new Error('Speech recognition preparation timed out.');
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  } catch {
    report('error');
    return 'error';
  }
}
window.HlasRecognition = { prepare: prepareRecognition };
function buttons() {
  window.dispatchEvent(
    new CustomEvent('hlas:manual-audio-state', {
      detail: { busy: recording || busy || preparing },
    }),
  );
  $('connect').disabled = busy || recording || preparing || listenerActive || refreshingMicrophones;
  $('microphone').disabled =
    busy || recording || preparing || listenerActive || refreshingMicrophones;
  $('refreshMicrophones').disabled =
    busy || recording || preparing || listenerActive || refreshingMicrophones;
  $('record').disabled = busy || recording || preparing || listenerActive || refreshingMicrophones;
  $('stop').disabled = !recording;
  $('transcribe').disabled =
    !recognitionEnabled() || !wav || busy || recording || preparing || listenerActive;
  $('continuousListen').disabled =
    !recognitionEnabled() ||
    (!listenerActive && (busy || recording || preparing || refreshingMicrophones));
  if (window.HlasResources?.active)
    for (const id of ['connect', 'record', 'transcribe', 'continuousListen', 'refreshMicrophones'])
      $(id).disabled = true;
  for (const id of ['model', 'device', 'vad']) $(id).disabled = busy || recording || listenerActive;
  $('export').disabled = !results.length || busy;
}
async function listDevices() {
  const request = ++deviceListRequest;
  const devices = (await navigator.mediaDevices.enumerateDevices()).filter(
    (d) => d.kind === 'audioinput',
  );
  if (request !== deviceListRequest) return;
  const selected = $('microphone').value;
  $('microphone').replaceChildren(new Option('System default microphone', ''));
  devices
    .filter((device) => device.deviceId && device.label)
    .map((device) => ({
      deviceId: device.deviceId,
      label: device.label,
    }))
    .sort((a, b) =>
      a.label.localeCompare(b.label, document.documentElement?.lang || 'en', {
        numeric: true,
        sensitivity: 'base',
      }),
    )
    .forEach((device) => {
      const option = new Option(device.label, device.deviceId);
      option.dataset.deviceLabel = device.label;
      $('microphone').add(option);
    });
  if (devices.some((d) => d.deviceId === selected)) $('microphone').value = selected;
  window.HlasSettings?.restoreSelect('microphone');
  microphoneDevices = devices;
  reportMicrophoneAvailability();
}
async function refreshMicrophones() {
  if (
    refreshingMicrophones ||
    busy ||
    recording ||
    preparing ||
    listenerActive ||
    window.HlasResources?.active ||
    !navigator.mediaDevices?.getUserMedia
  )
    return;
  refreshingMicrophones = true;
  buttons();
  let permissionStream;
  try {
    permissionStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    await listDevices();
  } catch (error) {
    status(
      error.name === 'NotAllowedError'
        ? 'Allow microphone access in your browser and try again.'
        : `Microphone: ${error.message}`,
      'error',
    );
  } finally {
    permissionStream?.getTracks().forEach((track) => track.stop());
    refreshingMicrophones = false;
    buttons();
  }
}
async function release() {
  cancelAnimationFrame(animation);
  animation = null;
  updateMeter = null;
  window.HlasJarvis?.detachMicrophone(stream);
  stream?.getTracks().forEach((t) => t.stop());
  if (context && context.state !== 'closed') await context.close();
  stream = context = source = analyser = recorder = sink = null;
  connected = false;
  renderOutput('levelText', () => {
    $('level').style.width = '0%';
    $('levelText').textContent = 'Microphone released';
  });
}
async function connect() {
  if (window.HlasResources?.active) return;
  preparing = true;
  buttons();
  prepareRecognition();
  try {
    await window.HlasSettings?.beforeSend?.();
    await release();
    const id = $('microphone').value;
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: id ? { exact: id } : undefined,
        channelCount: 1,
        ...(window.HlasSettings?.speechRecognition?.microphone?.manual || {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        }),
      },
    });
    if (window.HlasResources?.active) {
      await release();
      return;
    }
    recordedDevice = stream.getAudioTracks()[0].label;
    context = new AudioContext();
    await context.resume();
    window.HlasJarvis?.attachMicrophone(context, stream);
    await context.audioWorklet.addModule('/recorder.js');
    source = context.createMediaStreamSource(stream);
    analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    recorder = new AudioWorkletNode(context, 'voice-recorder');
    sink = context.createGain();
    sink.gain.value = 0;
    source.connect(analyser);
    source.connect(recorder);
    recorder.connect(sink);
    sink.connect(context.destination);
    connected = true;
    await listDevices();
    const samples = new Float32Array(analyser.fftSize);
    function meter() {
      animation = null;
      if (!analyser) return;
      if (!recording && !outputVisible()) return;
      analyser.getFloatTimeDomainData(samples);
      const peak = samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      const rms = Math.sqrt(samples.reduce((s, v) => s + v * v, 0) / samples.length);
      const db = 20 * Math.log10(Math.max(rms, 1e-6));
      const level = Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
      renderOutput('levelText', () => {
        $('level').style.width = level + '%';
        $('level').style.background = peak >= 0.99 ? '#eb9d8a' : 'var(--accent)';
        $('level').parentElement.setAttribute('aria-valuenow', String(Math.round(level)));
        $('levelText').textContent =
          peak >= 0.99 ? 'Too loud — lower microphone volume' : `Level ${Math.round(db)} dBFS`;
      });
      if (recording) {
        audioStats.peak = Math.max(audioStats.peak, peak);
        audioStats.dbSum += db;
        audioStats.frames++;
        if (peak >= 0.99) audioStats.clips++;
      }
      animation = requestAnimationFrame(meter);
    }
    updateMeter = meter;
    meter();
    status('Microphone connected. Speak a few words and check the level.');
  } catch (e) {
    if (['NotFoundError', 'OverconstrainedError'].includes(e.name))
      reportMicrophoneAvailability(false);
    await release();
    status(
      e.name === 'NotAllowedError'
        ? 'Allow microphone access in your browser and try again.'
        : `Microphone: ${e.message}`,
      'error',
    );
  } finally {
    preparing = false;
    buttons();
  }
}
function makeWav(samples) {
  const buffer = new ArrayBuffer(44 + samples.length * 2),
    view = new DataView(buffer);
  const text = (offset, s) => [...s].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) =>
    view.setInt16(
      44 + i * 2,
      Math.round(Math.max(-1, Math.min(1, s)) * (s < 0 ? 32768 : 32767)),
      true,
    ),
  );
  return new Blob([buffer], { type: 'audio/wav' });
}
async function startRecording() {
  window.dispatchEvent(new CustomEvent('hlas:microphone-start'));
  if (!connected) await connect();
  if (!connected) return;
  // A new recording starts a new comparison; previous results can be exported first.
  wav = null;
  results = [];
  renderResults();
  recordingId++;
  currentTranscriptId = 'manual-' + recordingId;
  $('playback').hidden = true;
  $('playback').pause();
  $('download').hidden = true;
  audioStats = { peak: 0, dbSum: 0, frames: 0, clips: 0 };
  recording = true;
  if (updateMeter && !animation) updateMeter();
  started = performance.now();
  recorder.port.postMessage('start');
  document.body.classList.add('recording');
  status('Recording. Click Stop recording after your sentence.');
  buttons();
  timer = setInterval(() => {
    const seconds = Math.floor((performance.now() - started) / 1000);
    renderOutput('timer', () => {
      $('timer').textContent = `00:${String(seconds).padStart(2, '0')}`;
    });
    if (seconds >= 60) stopRecording();
  }, 100);
}
async function stopRecording(options = {}) {
  if (!recording) return;
  recording = false;
  preparing = true;
  clearInterval(timer);
  buttons();
  document.body.classList.remove('recording');
  let created = false;
  try {
    const rate = context.sampleRate;
    const blocks = await new Promise((resolve) => {
      recorder.port.onmessage = ({ data }) => resolve(data.blocks);
      recorder.port.postMessage('stop');
    });
    frozenStats = { ...audioStats, device: recordedDevice };
    await release();
    const length = blocks.reduce((sum, b) => sum + b.length, 0);
    if (length / rate < 0.3)
      throw new Error('The recording is too short. Record at least one complete sentence.');
    const merged = new Float32Array(length);
    let offset = 0;
    blocks.forEach((b) => {
      merged.set(b, offset);
      offset += b.length;
    });
    const offline = new OfflineAudioContext(1, Math.ceil((length / rate) * 16000), 16000);
    const buffer = offline.createBuffer(1, length, rate);
    buffer.copyToChannel(merged, 0);
    const input = offline.createBufferSource();
    input.buffer = buffer;
    input.connect(offline.destination);
    input.start();
    const rendered = await offline.startRendering();
    wav = makeWav(rendered.getChannelData(0));
    created = true;
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    audioUrl = URL.createObjectURL(wav);
    $('playback').src = audioUrl;
    $('playback').hidden = false;
    $('download').href = audioUrl;
    $('download').download = 'cesky-hlas.wav';
    $('download').hidden = false;
    $('audioInfo').textContent = `${(length / rate).toFixed(1)} s · mono WAV · 16 kHz`;
    $('levelText').textContent = 'Microphone released';
    status(
      frozenStats.peak < 0.015
        ? 'The voice is very quiet. Listen to the recording first.'
        : frozenStats.clips > 0
          ? 'Possible clipping detected. Listen to the recording.'
          : 'Recording ready. Listen to it before transcribing.',
    );
  } catch (e) {
    await release();
    status(e.message, 'error');
  } finally {
    preparing = false;
    buttons();
  }
  if (created && options.transcribe !== false && $('autoTranscribe').checked)
    await runTranscription();
}
function words(text) {
  return text.toLocaleLowerCase('cs').match(/[\p{L}\p{N}]+/gu) || [];
}
function wer(reference, hypothesis) {
  const a = words(reference),
    b = words(hypothesis);
  if (!a.length) return null;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return Math.round((row[b.length] / a.length) * 100);
}
function renderResults() {
  const holder = $('results');
  holder.replaceChildren();
  if (!results.length) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = 'Transcripts and measured times will appear here.';
    holder.append(p);
  }
  results.forEach((r) => {
    const article = document.createElement('article');
    article.className = 'result';
    const top = document.createElement('div');
    top.className = 'result-top';
    top.textContent =
      r.model === 'elevenlabs'
        ? 'ElevenLabs - online'
        : `${r.model} / ${r.device === 'cuda' ? 'NVIDIA GPU' : 'CPU'} / VAD ${r.vad ? 'on' : 'off'}`;
    const transcript = document.createElement('p');
    transcript.className = 'transcript';
    transcript.textContent = r.text || r.raw_text || 'No speech recognized.';
    const metrics = document.createElement('div');
    metrics.className = 'metrics';
    const error = wer($('reference').value, r.text);
    for (const [label, value] of [
      ['Transcript', `${r.transcribe_seconds} s`],
      ...(r.model === 'elevenlabs' ? [] : [['Loading / download', `${r.load_seconds} s`]]),
      ['RTF', r.rtf],
      ['Chybovost slov', error === null ? 'enter expected text' : `${error} %`],
      ...(r.diagnostic_id ? [['Diagnostic ID', r.diagnostic_id]] : []),
    ]) {
      const span = document.createElement('span');
      span.textContent = label + ': ';
      const b = document.createElement('b');
      b.textContent = value;
      span.append(b);
      metrics.append(span);
    }
    article.append(top, transcript, metrics);
    if (r.rejected) {
      const warning = document.createElement('p');
      warning.className = 'error';
      warning.textContent = 'Uncertain transcript or non-speech audio — not sent.';
      article.append(warning);
    }
    holder.append(article);
  });
  buttons();
}
async function runTranscription() {
  if (!recognitionEnabled() || !wav || busy) return;
  const { signal } = (manualTranscription = new AbortController());
  $('playback').pause();
  busy = true;
  buttons();
  status('Preparing transcription…', 'busy');
  try {
    await window.HlasSettings?.beforeSend?.();
    if (signal.aborted) return;
    const query = new URLSearchParams({
      model: $('model').value,
      device: $('device').value,
      vad: String($('vad').checked),
    });
    query.set(
      'language',
      $('recognitionLanguage')?.value === 'auto'
        ? 'auto'
        : ['cs', 'en'].includes($('recognitionLanguage')?.value)
          ? $('recognitionLanguage').value
          : $('communicationLanguage')?.value || 'cs',
    );
    const response = await fetch('/api/transcribe?' + query, {
      method: 'POST',
      headers: {
        'Content-Type': 'audio/wav',
        'X-Local-Token': window.HlasSettings?.csrf || '',
      },
      body: wav,
      signal,
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    while (!signal.aborted) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (signal.aborted) return;
      const res = await fetch('/api/status', { signal });
      if (!res.ok) throw new Error('The server is not responding.');
      const state = await res.json();
      if (signal.aborted) return;
      status(state.message, state.phase === 'error' ? 'error' : 'busy');
      if (state.job_id !== body.job_id)
        throw new Error('Another request took over transcription. Try again.');
      if (state.phase === 'error') break;
      if (state.phase === 'done') {
        window.HlasVoiceReadiness?.set('recognition', 'ready');
        results.push({ ...state.result, recording_id: recordingId, input: frozenStats });
        renderResults();
        window.dispatchEvent(
          new CustomEvent('hlas:transcript', {
            detail: { text: state.result.text, id: currentTranscriptId, source: 'manual' },
          }),
        );
        status('Done. Select another model and transcribe the same recording to compare.');
        break;
      }
    }
  } catch (e) {
    if (!signal.aborted) status(`Transcription failed: ${e.message}`, 'error');
  } finally {
    manualTranscription = null;
    busy = false;
    buttons();
  }
}
$('connect').onclick = connect;
$('refreshMicrophones').onclick = refreshMicrophones;
$('record').onclick = startRecording;
$('stop').onclick = stopRecording;
$('microphone').onchange = () => {
  reportMicrophoneAvailability();
  release().then(() => {
    $('levelText').textContent = 'Microphone changed — reconnect it.';
    buttons();
  });
};
$('transcribe').onclick = runTranscription;
$('model').addEventListener('change', () => void prepareRecognition());
window.addEventListener('hlas:elevenlabs-key', () => {
  if ($('model').value === 'elevenlabs') {
    recognitionRevision++;
    recognitionPreparation = null;
    void prepareRecognition();
  }
});
$('recognitionEnabled').addEventListener('change', () => {
  recognitionDeferred = recognitionEnabled() && !!window.HlasResources?.active;
  if (recognitionEnabled()) void prepareRecognition();
  else {
    recognitionRevision++;
    recognitionPreparation = null;
    manualTranscription?.abort();
    window.HlasVoiceReadiness?.set('recognition', 'disabled');
    if (busy) status('Speech recognition is disabled.');
  }
  buttons();
});
$('reference').oninput = renderResults;
$('useSample').onclick = () => {
  $('reference').value = $('sampleText').textContent;
  renderResults();
};
$('export').onclick = () => {
  const payload = {
    reference: $('reference').value,
    results: results.map((r) => ({ ...r, wer_percent: wer($('reference').value, r.text) })),
  };
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = 'vysledky-prepisu.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
window.addEventListener('hlas:stop-all', () => {
  if (recording) void stopRecording({ transcribe: false });
  else if (connected) void release().then(buttons);
});
window.addEventListener('beforeunload', () => stream?.getTracks().forEach((t) => t.stop()));
window.addEventListener('hlas:listener-start', () => {
  listenerActive = true;
  release().then(buttons);
  buttons();
});
window.addEventListener('hlas:listener-stop', () => {
  listenerActive = false;
  buttons();
});
window.addEventListener('hlas:microphone-connected', () => listDevices().catch(() => {}));
window.addEventListener('hlas:listener-result', (event) => {
  const { result, blob, duration } = event.detail;
  wav = blob;
  results = [result];
  recordingId++;
  currentTranscriptId = event.detail.id;
  frozenStats = { device: event.detail.device, source: 'continuous' };
  if (audioUrl) URL.revokeObjectURL(audioUrl);
  audioUrl = URL.createObjectURL(wav);
  $('playback').src = audioUrl;
  $('playback').hidden = false;
  $('download').href = audioUrl;
  $('download').download = result.diagnostic_id
    ? `recognition-${result.diagnostic_id}.wav`
    : 'hlasova-otazka.wav';
  $('download').hidden = false;
  $('audioInfo').textContent = `${duration.toFixed(1)} s · voice mode`;
  renderResults();
  status('Transcription complete.');
});
if (!navigator.mediaDevices?.getUserMedia) {
  $('refreshMicrophones').disabled = true;
  reportMicrophoneAvailability(false);
  status('Open http://127.0.0.1:8765 in a current version of Edge or Chrome.', 'error');
} else {
  listDevices().catch(() => {});
  navigator.mediaDevices.addEventListener('devicechange', () => listDevices().catch(() => {}));
  buttons();
}

// Keep the test sentence in the speech language, independently of UI labels.
function updateSampleLanguage() {
  $('sampleText').textContent =
    $('communicationLanguage').value === 'en'
      ? 'Hello, today I am testing speech recognition. Tomorrow at half past two, remind me of a meeting with Peter.'
      : 'Ahoj, dnes zkouším české rozpoznávání řeči. Zítra v půl třetí mi připomeň schůzku s Petrem.';
}
window.addEventListener('hlas:communication-language', updateSampleLanguage);
window.addEventListener('hlas:resource-state', async () => {
  if (window.HlasResources.active) {
    recognitionDeferred ||= !!recognitionPreparation;
    recognitionRevision++;
    recognitionPreparation = null;
    if (recording) await stopRecording({ transcribe: false });
    else await release();
  } else if (recognitionDeferred) {
    recognitionDeferred = false;
    void prepareRecognition();
  }
  buttons();
});
updateSampleLanguage();
