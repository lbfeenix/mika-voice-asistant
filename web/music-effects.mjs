function backgroundBuffer(context, preset) {
  const buffer = context.createBuffer(2, 4 * context.sampleRate, context.sampleRate);
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    let smooth = 0;
    let drop = 0;
    for (let index = 0; index < samples.length; index++) {
      const noise = Math.random() * 2 - 1;
      smooth = smooth * 0.96 + noise * 0.04;
      if (preset === 'rain') {
        drop = Math.max(drop * 0.993, Math.random() < 0.002 ? Math.random() : 0);
        samples[index] = noise * (0.12 + drop * 0.22) + smooth * 0.34;
      } else {
        samples[index] = smooth * 0.65;
      }
    }
    const fade = Math.round(context.sampleRate * 0.01);
    for (let index = 0; index < fade; index++) {
      samples[index] *= index / fade;
      samples[samples.length - index - 1] *= index / fade;
    }
  }
  return buffer;
}

// The processor accepts any upstream AudioNode and can be configured per instance.
export class MusicEffects {
  constructor(context, input, output) {
    Object.assign(this, { context, input, output });
    this.buffers = new Map();
    this.mode = '';
    this.live = false;
  }

  configure({ mode, intensity, background, rate }) {
    const currentTime = this.context.currentTime;
    if (mode !== this.mode || (mode === 'ambient' && background !== this.background)) {
      this.disconnect();
      this.mode = mode;
      this.background = background;
      this.connect();
    }
    if (mode === 'ambient') {
      this.ambientGain.gain.setTargetAtTime(this.live ? intensity * 0.6 : 0, currentTime, 0.03);
      this.ambientLevel = intensity * 0.6;
    }
    if (mode === 'bilateral') {
      const depth = intensity / 2;
      this.left.gain.setTargetAtTime(1 - depth, currentTime, 0.03);
      this.right.gain.setTargetAtTime(1 - depth, currentTime, 0.03);
      this.leftSweep.gain.setTargetAtTime(depth, currentTime, 0.03);
      this.rightSweep.gain.setTargetAtTime(-depth, currentTime, 0.03);
      this.oscillator.frequency.setTargetAtTime(rate, currentTime, 0.03);
    }
    if (mode === 'focus') {
      this.shelf.gain.setTargetAtTime(-10 * intensity, currentTime, 0.03);
      this.presence.gain.setTargetAtTime(-5 * intensity, currentTime, 0.03);
      this.compressor.threshold.setTargetAtTime(-22 * intensity, currentTime, 0.03);
    }
  }

  setPlaying(live) {
    this.live = live;
    if (this.mode === 'ambient') {
      this.ambientGain.gain.setTargetAtTime(
        live ? this.ambientLevel : 0,
        this.context.currentTime,
        0.02,
      );
      if (live) this.startBackground();
      else this.stopBackground();
    }
  }

  startBackground() {
    if (this.generator) return;
    const preset = this.background;
    if (!this.buffers.has(preset)) this.buffers.set(preset, backgroundBuffer(this.context, preset));
    this.generator = this.context.createBufferSource();
    this.generator.buffer = this.buffers.get(preset);
    this.generator.loop = true;
    this.generator.connect(this.ambientGain);
    this.generator.start();
  }

  stopBackground() {
    if (!this.generator) return;
    this.generator.stop();
    this.generator.disconnect();
    this.generator = null;
  }

  connect() {
    const context = this.context;
    const node = (factory) => {
      const value = factory();
      this.nodes.push(value);
      return value;
    };
    const gain = (value) => {
      const result = node(() => context.createGain());
      result.gain.value = value;
      return result;
    };
    // Disconnect only our own input tap. Other consumers can use the same source.
    this.entry = gain(1);
    this.input.connect(this.entry);
    if (this.mode === 'bilateral') {
      this.entry.channelCount = 2;
      this.entry.channelCountMode = 'explicit';
      const channels = node(() => context.createChannelSplitter(2));
      const stereo = node(() => context.createChannelMerger(2));
      this.left = gain(1);
      this.right = gain(1);
      this.leftSweep = gain(0);
      this.rightSweep = gain(0);
      this.oscillator = node(() => context.createOscillator());
      this.entry.connect(channels);
      channels.connect(this.left, 0);
      channels.connect(this.right, 1);
      this.left.connect(stereo, 0, 0);
      this.right.connect(stereo, 0, 1);
      this.oscillator.connect(this.leftSweep).connect(this.left.gain);
      this.oscillator.connect(this.rightSweep).connect(this.right.gain);
      stereo.connect(this.output);
      this.oscillator.start();
    } else if (this.mode === 'focus') {
      this.shelf = node(() => context.createBiquadFilter());
      this.shelf.type = 'highshelf';
      this.shelf.frequency.value = 3500;
      this.presence = node(() => context.createBiquadFilter());
      this.presence.type = 'peaking';
      this.presence.frequency.value = 1700;
      this.presence.Q.value = 0.8;
      this.compressor = node(() => context.createDynamicsCompressor());
      this.compressor.threshold.value = 0;
      this.compressor.knee.value = 0;
      this.compressor.ratio.value = 2.5;
      this.entry.connect(this.shelf).connect(this.presence).connect(this.compressor);
      this.compressor.connect(this.output);
    } else {
      this.entry.connect(this.output);
      if (this.mode === 'ambient') {
        this.ambientGain = gain(0);
        this.ambientGain.connect(this.output);
        if (this.live) this.startBackground();
      }
    }
  }

  disconnect() {
    this.stopBackground();
    this.oscillator?.stop();
    this.oscillator = null;
    if (this.entry) this.input.disconnect(this.entry);
    for (const node of this.nodes ?? []) node.disconnect();
    this.nodes = [];
    this.entry = null;
  }
}
