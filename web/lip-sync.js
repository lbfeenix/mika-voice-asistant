/* Amplitude envelope of assistant WAVs. Never reads microphone audio. */
(function (root) {
  'use strict';
  function envelope(buffer) {
    const v = new DataView(buffer),
      tag = (p) => String.fromCharCode(...new Uint8Array(buffer, p, 4));
    if (v.byteLength < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE')
      throw new Error('Invalid WAV for lip sync.');
    let format = 0,
      channels = 0,
      rate = 0,
      bits = 0,
      start = 0,
      size = 0;
    for (let p = 12; p + 8 <= v.byteLength;) {
      const n = v.getUint32(p + 4, true),
        end = p + 8 + n;
      if (end > v.byteLength) throw new Error('Incomplete WAV.');
      if (tag(p) === 'fmt ' && n >= 16) {
        format = v.getUint16(p + 8, true);
        channels = v.getUint16(p + 10, true);
        rate = v.getUint32(p + 12, true);
        bits = v.getUint16(p + 22, true);
      }
      if (tag(p) === 'data') {
        start = p + 8;
        size = n;
      }
      p = end + (n % 2);
    }
    if (format !== 1 || bits !== 16 || channels < 1 || !rate || !start)
      throw new Error('Animation requires a 16-bit PCM WAV file.');
    const samples = Math.floor(size / (2 * channels)),
      hop = Math.max(1, Math.round(rate * 0.02)),
      frames = [];
    for (let i = 0; i < samples; i += hop) {
      let energy = 0;
      const count = Math.min(hop, samples - i);
      for (let k = 0; k < count; k++) {
        let x = 0;
        for (let c = 0; c < channels; c++)
          x += v.getInt16(start + ((i + k) * channels + c) * 2, true) / 32768;
        energy += (x / channels) ** 2;
      }
      frames.push(Math.sqrt(energy / count));
    }
    const sorted = frames.filter((x) => x > 0.008).sort((a, b) => a - b);
    const scale = Math.max(0.045, sorted[Math.floor(sorted.length * 0.9)] || 0.1);
    return {
      step: hop / rate,
      duration: samples / rate,
      frames: frames.map((x) => (x < 0.008 ? 0 : Math.min(1, Math.max(0, (x - 0.008) / scale)))),
    };
  }
  function sample(clip, time, playing) {
    if (!playing || !clip || !Number.isFinite(time) || time < 0 || time >= clip.duration) return 0;
    return clip.frames[Math.min(clip.frames.length - 1, Math.floor(time / clip.step))] || 0;
  }
  root.AvatarLipSync = { envelope, sample };
})(typeof window === 'undefined' ? globalThis : window);
