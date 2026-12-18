// PCM streaming over a bounded NDJSON response. Web Audio schedules adjacent
// buffers continuously; the existing media element retains pause and volume.
(function (root) {
  'use strict';
  const LIMIT = 64 * 1024 * 1024;
  const END_SILENCE_SECONDS = 0.125;
  let context = null;
  const pendingPlayback = new Set();
  function audioContext() {
    const Constructor = root.AudioContext || root.webkitAudioContext;
    if (!Constructor) throw new Error('This browser does not support streamed audio playback.');
    return context || (context = new Constructor());
  }
  function unlock() {
    if (context || root.HlasSettings?.get?.('speechVoice')) {
      try {
        audioContext()
          .resume()
          .catch(() => {});
      } catch {}
    }
    for (const playback of pendingPlayback) playback.play();
  }
  root.addEventListener?.('click', unlock);
  root.addEventListener?.('pointerdown', unlock);
  root.addEventListener?.('keydown', unlock);
  function pcm(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tag = (p) => String.fromCharCode(...bytes.subarray(p, p + 4));
    if (bytes.length < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE')
      throw new Error('XTTS returned invalid audio.');
    let rate = 0,
      data = null;
    for (let p = 12; p + 8 <= bytes.length;) {
      const length = view.getUint32(p + 4, true),
        end = p + 8 + length;
      if (end > bytes.length) throw new Error('XTTS returned invalid audio.');
      if (tag(p) === 'fmt ' && length >= 16) {
        if (
          view.getUint16(p + 8, true) !== 1 ||
          view.getUint16(p + 10, true) !== 1 ||
          view.getUint16(p + 22, true) !== 16
        )
          throw new Error('XTTS returned invalid audio.');
        rate = view.getUint32(p + 12, true);
      }
      if (tag(p) === 'data') data = bytes.subarray(p + 8, end);
      p = end + (length % 2);
    }
    if (!rate || !data?.length || data.length % 2) throw new Error('XTTS returned invalid audio.');
    return { rate, data };
  }
  class Output {
    constructor() {
      this.context = audioContext();
      this.destination = this.context.createMediaStreamDestination();
      // Prime the media stream without consuming speech while its player starts.
      this.silence = this.context.createConstantSource();
      this.silence.offset.value = 0;
      this.silence.connect(this.destination);
      this.silence.start();
    }
    attach(player) {
      this.player = player;
      if (player.srcObject !== this.destination.stream) {
        player.removeAttribute('src');
        player.srcObject = this.destination.stream;
      }
    }
    stop() {
      if (this.player?.srcObject === this.destination.stream) {
        this.player.pause();
        this.player.srcObject = null;
      }
      for (const track of this.destination.stream.getTracks()) track.stop();
      this.silence.stop();
      this.silence.disconnect();
      this.destination.disconnect?.();
    }
  }
  class Playback {
    constructor(cues = [], minimumBufferedSeconds = 0) {
      this.cues = cues;
      this.minimumBufferedSeconds = minimumBufferedSeconds;
      this.records = [];
      this.sources = new Set();
      this.total = 0;
      this.samples = 0;
      this.done = false;
      this.closed = false;
      this.started = false;
    }
    append(packet) {
      if (this.closed) throw new Error('Speech was stopped.');
      const raw = atob(packet.wav);
      this.appendBytes(Uint8Array.from(raw, (char) => char.charCodeAt(0)));
    }
    appendBytes(bytes) {
      if (this.closed) throw new Error('Speech was stopped.');
      const part = pcm(bytes);
      this.total += part.data.length;
      if (this.total > LIMIT) throw new Error('XTTS audio exceeded the streaming size limit.');
      if (this.rate && this.rate !== part.rate) throw new Error('XTTS returned invalid audio.');
      this.rate = part.rate;
      const record = { ...part, bytes, offset: this.samples / part.rate };
      this.samples += part.data.length / 2;
      this.records.push(record);
      if (this.scheduling) this.schedule(record);
      else this.schedulePending();
    }
    start(player, onEnd, onBlocked, output = null, onPlay = () => {}) {
      if (this.closed || this.started) return;
      this.started = true;
      this.player = player;
      this.onEnd = onEnd;
      this.onBlocked = onBlocked;
      this.onPlay = onPlay;
      this.ownsOutput = !output;
      this.output = output || new Output();
      this.output.attach(player);
      this.context = this.output.context;
      this.destination = this.output.destination;
      pendingPlayback.add(this);
      this.play();
      this.unlockTimer = setTimeout(() => {
        if (!this.closed && this.context.state === 'suspended') {
          this.blocked();
        }
      }, 250);
      this.checkEnd();
    }
    blocked() {
      if (this.closed || this.scheduling || this.waitingForGesture) return;
      this.waitingForGesture = true;
      this.onBlocked();
    }
    play() {
      if (this.closed || this.scheduling) return;
      this.resume();
      this.player
        .play()
        .then(() => {
          this.mediaReady = true;
          this.schedulePending();
        })
        .catch(() => {
          this.blocked();
        });
    }
    schedulePending() {
      if (
        this.closed ||
        this.scheduling ||
        !this.mediaReady ||
        this.player.paused ||
        this.context.state !== 'running' ||
        (!this.done && this.samples / this.rate < this.minimumBufferedSeconds)
      )
        return;
      // The media element and AudioContext must both be ready before consuming PCM.
      // Otherwise the first buffers can finish silently while play() is still pending.
      this.scheduling = true;
      pendingPlayback.delete(this);
      clearTimeout(this.unlockTimer);
      this.next = this.context.currentTime + 0.08;
      for (const record of this.records) this.schedule(record);
      this.scheduleEndSilence();
      this.onPlay();
      this.checkEnd();
    }
    schedule(record) {
      const buffer = this.context.createBuffer(1, record.data.length / 2, record.rate),
        channel = buffer.getChannelData(0);
      const view = new DataView(record.data.buffer, record.data.byteOffset, record.data.byteLength);
      for (let i = 0; i < channel.length; i++) channel[i] = view.getInt16(i * 2, true) / 32768;
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.connect(this.destination);
      record.start = Math.max(this.next, this.context.currentTime + 0.04);
      record.end = record.start + buffer.duration;
      this.next = record.end;
      this.sources.add(source);
      source.onended = () => {
        this.sources.delete(source);
        source.disconnect();
        this.checkEnd();
      };
      source.start(record.start);
    }
    pause() {
      if (this.started && !this.closed) this.context.suspend().catch(() => {});
    }
    resume(playing = false) {
      if (playing) this.mediaReady = true;
      if (this.started && !this.closed)
        this.context
          .resume()
          .then(() => this.schedulePending())
          .catch(() => {
            this.blocked();
          });
    }
    complete() {
      this.done = true;
      this.schedulePending();
      this.scheduleEndSilence();
      this.checkEnd();
    }
    scheduleEndSilence() {
      if (!this.scheduling || !this.done || this.closed || this.endSilence || !this.rate) return;
      this.endSilence = true;
      // Keep the shared output running briefly after the final block of each sentence.
      // Never insert this silence between technical blocks within a streamed sentence.
      this.schedule({
        rate: this.rate,
        data: new Uint8Array(Math.round(this.rate * END_SILENCE_SECONDS) * 2),
      });
    }
    checkEnd() {
      if (this.scheduling && this.done && !this.closed && !this.sources.size) {
        this.stop();
        this.onEnd?.();
      }
    }
    stop() {
      if (this.closed) return;
      this.closed = true;
      pendingPlayback.delete(this);
      clearTimeout(this.unlockTimer);
      for (const source of this.sources) {
        source.onended = null;
        try {
          source.stop();
        } catch {}
        source.disconnect();
      }
      this.sources.clear();
      if (this.ownsOutput) this.output.stop();
    }
    frame() {
      if (!this.started || this.closed) return null;
      const time = this.context.currentTime,
        record = this.records.find((item) => item.start <= time && time < item.end);
      if (record && !record.envelope && root.AvatarLipSync)
        record.envelope = root.AvatarLipSync.envelope(record.bytes.buffer);
      return {
        clip: record?.envelope,
        time: record ? time - record.start : 0,
        playing: !this.player.paused && !!record,
        cues: this.cues,
        elapsed: record ? record.offset + time - record.start : 0,
        duration: this.samples / this.rate,
      };
    }
    blob() {
      const header = new ArrayBuffer(44),
        view = new DataView(header),
        tag = (offset, text) => {
          for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
        };
      tag(0, 'RIFF');
      view.setUint32(4, 36 + this.total, true);
      tag(8, 'WAVE');
      tag(12, 'fmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, this.rate, true);
      view.setUint32(28, this.rate * 2, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      tag(36, 'data');
      view.setUint32(40, this.total, true);
      return new Blob([header, ...this.records.map((record) => record.data)], {
        type: 'audio/wav',
      });
    }
  }
  async function consume(response, onPacket, signal) {
    if (!response.body?.getReader)
      throw new Error('This browser does not support streamed audio playback.');
    const reader = response.body.getReader(),
      decoder = new TextDecoder();
    let pending = '',
      done = false;
    const abort = () => {
      reader.cancel().catch(() => {});
    };
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    try {
      while (!done) {
        const result = await reader.read();
        if (signal?.aborted)
          throw Object.assign(new Error('Speech was stopped.'), { name: 'AbortError' });
        pending += decoder.decode(result.value || new Uint8Array(), { stream: !result.done });
        if (pending.length > LIMIT)
          throw new Error('XTTS audio exceeded the streaming size limit.');
        let end;
        while ((end = pending.indexOf('\n')) >= 0) {
          const line = pending.slice(0, end);
          pending = pending.slice(end + 1);
          if (!line.trim()) continue;
          const packet = JSON.parse(line);
          if (packet.ok !== true)
            throw new Error(packet.error || 'XTTS could not generate speech.');
          if (!['audio', 'done'].includes(packet.event) || done)
            throw new Error('XTTS returned invalid audio.');
          await onPacket(packet);
          if (packet.event === 'done') done = true;
        }
        if (result.done && !done) throw new Error('The XTTS audio stream ended unexpectedly.');
      }
    } finally {
      signal?.removeEventListener('abort', abort);
      try {
        await reader.cancel();
      } catch {}
      reader.releaseLock();
    }
  }
  root.HlasAudioStream = { Output, Playback, consume, pcm, unlock };
  if (typeof module !== 'undefined') module.exports = root.HlasAudioStream;
})(typeof window === 'undefined' ? globalThis : window);
