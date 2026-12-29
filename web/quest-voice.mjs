import './lip-sync.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function toPcm(samples, rate) {
  if (samples.length < rate * 0.3) throw new Error('Hold the pinch or trigger longer to speak.');
  const offline = new OfflineAudioContext(1, Math.round((samples.length * 16000) / rate), 16000);
  const buffer = offline.createBuffer(1, samples.length, rate);
  buffer.copyToChannel(samples, 0);
  const source = offline.createBufferSource();
  source.buffer = buffer;
  source.connect(offline.destination);
  source.start();
  const rendered = await offline.startRendering();
  const pcm = new Int16Array(rendered.length);
  rendered.getChannelData(0).forEach((value, index) => {
    pcm[index] = Math.round(Math.max(-1, Math.min(1, value)) * (value < 0 ? 32768 : 32767));
  });
  return pcm;
}

export class QuestConnection {
  constructor(token, status) {
    this.token = token;
    this.status = status;
  }

  async request(path, body, timeout = 15000, signal) {
    const deadline = Date.now() + 90000;
    let delay = 500;
    while (true) {
      signal?.throwIfAborted();
      let response;
      try {
        response = await fetch(path, {
          method: body ? 'POST' : 'GET',
          headers: { Authorization: 'Bearer ' + this.token },
          signal: signal
            ? AbortSignal.any([signal, AbortSignal.timeout(timeout)])
            : AbortSignal.timeout(timeout),
          body,
        });
        if (response.ok) {
          if (response.headers.get('Content-Type')?.startsWith('application/json'))
            return await response.json();
          return await response.arrayBuffer();
        }
      } catch (error) {
        signal?.throwIfAborted();
        if (Date.now() >= deadline)
          throw new Error('Connection lost. Check Wi-Fi and the PC.', { cause: error });
        this.status('Reconnecting to Mika…');
        await wait(delay);
        delay = Math.min(4000, delay * 2);
        continue;
      }
      throw Object.assign(new Error((await response.json()).error), { status: response.status });
    }
  }

  async send(pcm, play, signal, motion) {
    const request = (path, body, timeout) => this.request(path, body, timeout, signal);
    const current = await request('/status');
    if (current.busy) throw new Error('Mika is still answering.');
    const turn = current.turn + 1;
    await request('/turn/' + turn, pcm);
    for (;;) {
      await wait(350);
      const result = await request('/status');
      if (result.turn !== turn) throw new Error('The conversation changed.');
      if (result.error) throw new Error(result.error);
      if (result.busy) continue;
      const reaction = result.reaction;
      const start = reaction?.motions?.length
        ? await motion.prepare(reaction.motions, (index) =>
            request('/motion/' + turn + '/' + index),
          )
        : null;
      let started = false;
      const startMotion = () => {
        if (started || signal?.aborted) return;
        started = true;
        if (reaction?.id) motion?.event(reaction.id);
        start?.();
      };
      try {
        for (let index = 0; index < result.count; index++) {
          const audio = await request('/audio/' + turn + '/' + index, null, 190000);
          await play(
            audio,
            reaction?.timing === 'together' ? startMotion : null,
            result.cues?.[index] || [],
          );
        }
      } finally {
        // A silent reaction or a speech failure must still run its gesture.
        startMotion();
      }
      return;
    }
  }
}

export class QuestVoice {
  constructor(connection, status) {
    this.connection = connection;
    this.lifetime = new AbortController();
    this.status = status;
    this.context = new AudioContext();
  }

  async prepare() {
    await this.context.resume();
    await this.context.audioWorklet.addModule('/quest-mic.js');
    this.mic = new AudioWorkletNode(this.context, 'quest-microphone');
    this.mic.connect(this.context.destination);
    this.mic.port.onmessage = ({ data }) => this.send(data);
    this.connection.audio.onRelease = () => {
      this.stop(true);
      this.source?.disconnect();
      this.source = null;
    };
  }

  start() {
    if (this.busy || this.recording || !this.connection.audio.microphone) return;
    if (this.activity) this.interrupt();
    const stream = this.connection.audio.stream;
    if (!stream?.active) return this.status('Microphone disconnected. Reopen MR.');
    if (!this.source) {
      this.source = this.context.createMediaStreamSource(stream);
      this.source.connect(this.mic);
    }
    this.connection.audio.pushToTalk(true);
    this.recording = true;

    this.mic.port.postMessage('start');
  }

  stop(cancel = false) {
    if (!this.recording) return;

    this.connection.audio.pushToTalk(false);
    this.recording = false;
    this.busy = !cancel;
    this.mic.port.postMessage(cancel ? 'cancel' : 'stop');
    if (cancel) this.status('Recording cancelled');
  }

  interrupt() {
    this.player?.stop();
    this.activityController?.abort();
    this.motion?.clear();
  }

  async play(bytes, onStart, cues = [], volume = 1, valid = () => true) {
    if (this.closed) return;
    const buffer = await this.context.decodeAudioData(bytes);
    if (this.closed || !valid()) return false;
    const player = this.context.createBufferSource();
    player.buffer = buffer;
    const gain = this.context.createGain();
    gain.gain.value = Math.max(0, Math.min(1, volume));
    player.connect(gain);
    // MR reactions are synthesized on demand and never enter Windows loopback.
    if (this.connection?.audio?.speakers !== false) gain.connect(this.context.destination);
    const clip = globalThis.AvatarLipSync.decoded(buffer);
    this.player = player;
    this.responding = true;
    this.motion.startSpeech();
    this.playback = {
      clip,
      cues,
      duration: buffer.duration,
      start: this.context.currentTime,
    };
    try {
      await new Promise((resolve) => {
        player.onended = resolve;
        player.start(this.playback.start);
        onStart?.();
      });
    } finally {
      this.playback = null;
      player.disconnect();
      gain.disconnect();
      this.player = null;
    }

    return true;
  }

  async playActivity(event, valid) {
    if (this.closed || this.busy || this.recording || !valid()) return false;
    this.activity = event;
    const controller = new AbortController();
    this.activityController = controller;
    const signal = AbortSignal.any([controller.signal, this.lifetime.signal]);
    const current = () => !signal.aborted && !this.recording && valid();
    try {
      const reaction = event.reaction;
      let start;
      if (reaction?.motions?.length) {
        try {
          start = await this.motion.prepare(reaction.motions, (i) =>
            this.connection.request(
              '/animation/' + encodeURIComponent(reaction.motions[i].id),
              null,
              30000,
              signal,
            ),
          );
        } catch (error) {
          if (!current()) return false;
          console.error('Could not load the event animation.', error);
        }
      }
      let started = false;
      const begin = () => {
        if (started || !current()) return;
        started = true;
        this.motion.automation.activity();
        if (reaction?.id) this.motion.event(reaction.id);
        start?.();
        if (event.gesture) this.motion.playGesture(event.gesture, this.motion.clock);
      };
      if (!current()) return false;
      if (!event.speech) {
        begin();
        return !!start && event.kind !== 'reminder';
      }
      try {
        const audio = await this.connection.request(
          '/event-audio/' + event.id,
          null,
          190000,
          signal,
        );
        if (!current()) return false;
        const together = !reaction || reaction.timing === 'together';
        const played = await this.play(
          audio,
          together ? begin : null,
          event.emotion ? [{ emotion: event.emotion, at: 0 }] : [],
          event.volume ?? 1,
          current,
        );
        return !!played && current();
      } finally {
        begin();
      }
    } finally {
      this.activity = null;
      this.responding = false;
      this.activityController = null;
    }
  }

  async send(samples) {
    if (this.closed) return;
    this.stop();
    try {
      const pcm = await toPcm(samples, this.context.sampleRate);
      await this.connection.send(
        pcm,
        (bytes, onStart, cues) => this.play(bytes, onStart, cues),
        this.lifetime.signal,
        this.motion,
      );
    } catch (error) {
      if (!this.closed) this.status(error.message);
    } finally {
      this.busy = false;
      this.responding = false;
    }
  }

  close() {
    if (this.closed) return;
    this.stop(true);
    this.closed = true;
    this.player?.stop();
    this.lifetime.abort();
    if (this.connection?.audio) this.connection.audio.onRelease = null;
    this.source?.disconnect();
    this.context.close();
  }
}
