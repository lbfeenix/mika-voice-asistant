// A bounded stereo FIFO absorbs local fetch jitter. Drop stale samples instead of accumulating delay.
class QuestOutput extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.channels = processorOptions.channels;
    this.sourceRate = processorOptions.sourceRate ?? sampleRate;
    this.ratio = this.sourceRate / sampleRate;
    this.network = !!processorOptions.network;
    this.prebuffer = Math.round(this.sourceRate * 0.16);
    this.maxReserve = Math.round(this.sourceRate * 0.45);
    if (this.network) this.configureBuffer(processorOptions.pcmBuffer);
    // Keep room for fragmented HTTP batches until the next render quantum.
    this.capacity = Math.round(this.sourceRate * (this.network ? 2.4 : 0.9));
    this.buffer = new Float32Array(this.capacity * this.channels);
    this.read = 0;
    this.write = 0;
    this.buffering = true;
    this.phase = 0;
    this.fadeFrames = Math.round(sampleRate * 0.005);
    this.fadeIn = 0;
    this.elapsed = 0;
    this.clockPeaks = new Float64Array(3);
    this.resetClock();
    this.longestGap = 0;
    this.interruptions = 0;
    this.overflows = 0;
    this.skippedFrames = 0;
    this.reportStart = 0;
    this.rendered = 0;
    this.started = false;
    this.reportIn = sampleRate;
    this.arrivals = [];
    this.minimum = Infinity;
    this.underrunFrame = -1;
    this.report = 0;
    this.port.onmessage = ({ data }) => {
      if (data.pcmBuffer) {
        if (this.network) this.configureBuffer(data.pcmBuffer);
        return;
      }
      if (data.stream) {
        this.stream = data.stream;
        for (const sequence of data.packets) {
          this.lastPacket = sequence;
          if (this.arrivals.length < 400)
            this.arrivals.push([sequence, data.received, currentFrame]);
        }
        data = data.samples;
      }
      if (this.started) {
        this.longestGap = Math.max(this.longestGap, this.elapsed);
        const gap = Math.round(this.elapsed * this.ratio);
        // Learn a larger reserve only when playback is actually waiting for data.
        if (!this.network && this.buffering && gap > this.prebuffer) {
          this.prebuffer = Math.min(this.maxReserve, gap + Math.round(this.sourceRate * 0.08));
        }
      }
      this.elapsed = 0;
      // Copy a complete batch in at most two operations, even across a ring wrap.
      const length = this.buffer.length;
      const samples = data.length > length ? data.subarray(data.length - length) : data;
      this.write += data.length;
      const offset = (this.write - samples.length) % length;
      const first = Math.min(samples.length, length - offset);
      this.buffer.set(first === samples.length ? samples : samples.subarray(0, first), offset);
      if (first < samples.length) this.buffer.set(samples.subarray(first));
      if (this.started) {
        // The earliest deliveries in each second give the best clock reference. Delayed
        // packets fall below this envelope. A catch-up batch returns to it.
        const position =
          (this.write - this.reportStart) / this.channels - this.rendered * this.ratio;
        this.peak = Math.max(this.peak, position);
      }
      if (this.write - this.read > this.buffer.length) {
        if (this.started) {
          this.interruptions++;
          this.overflows++;
          if (this.network) {
            this.skippedFrames += (this.write - this.read) / this.channels - this.prebuffer;
            this.fadeIn = this.fadeFrames;
          }
        }
        this.read = this.write - this.prebuffer * this.channels;
        this.phase = 0;
        this.resetClock();
      }
    };
  }
  resetClock() {
    this.peak = -Infinity;
    this.clockWindows = 0;
    this.correction = 0;
    this.speed = this.ratio;
  }

  updateClock() {
    // The reserve is a startup threshold, never a playback-rate control. Wait for
    // several seconds of consistent evidence before compensating a real rate mismatch.
    if (!Number.isFinite(this.peak) || this.buffering) {
      this.clockWindows = 0;
      this.peak = -Infinity;
      return;
    }
    const slot = this.clockWindows % this.clockPeaks.length;
    const previous = this.clockPeaks[(slot + 1) % this.clockPeaks.length];
    const middle = this.clockPeaks[(slot + 2) % this.clockPeaks.length];
    this.clockPeaks[slot] = this.peak;
    this.clockWindows++;
    if (this.clockWindows >= this.clockPeaks.length) {
      const rate = (this.peak - previous) / (2 * this.sourceRate);
      // Reject a single late or early window. A clock mismatch has the same slope
      // on both sides of the middle observation, within a few render quanta.
      const jitter = Math.abs(this.peak - 2 * middle + previous);
      if (jitter <= this.sourceRate * 0.008 && Math.abs(rate) <= 0.03) {
        this.correction = Math.abs(rate) < 0.001 ? 0 : Math.max(-0.025, Math.min(0.025, rate));
      }
    }
    this.peak = -Infinity;
  }

  configureBuffer({ reserveMs = 200, limitMs = 250 } = {}) {
    if (
      !Number.isInteger(reserveMs) ||
      !Number.isInteger(limitMs) ||
      reserveMs < 50 ||
      reserveMs > 1000 ||
      limitMs < reserveMs + 10 ||
      limitMs > 1200
    )
      return;
    this.prebuffer = Math.round((this.sourceRate * reserveMs) / 1000);
    this.maxReserve = Math.round((this.sourceRate * limitMs) / 1000);
  }

  trimBacklog() {
    // All chunks delivered in this quantum belong to the same catch-up burst.
    const live = this.write - this.prebuffer * this.channels;
    const buffer = this.buffer;
    if (this.started) this.skippedFrames += (live - this.read) / this.channels;
    if (!this.buffering) {
      // Crossfade the old and new positions in place, keeping both stereo channels aligned.
      const frames = Math.round(this.sourceRate * 0.005);
      for (let frame = 0; frame < frames; frame++) {
        const mix = (frame + 1) / frames;
        for (let channel = 0; channel < this.channels; channel++) {
          const offset = frame * this.channels + channel;
          const previous = buffer[(this.read + offset) % buffer.length];
          const next = (live + offset) % buffer.length;
          buffer[next] = previous + mix * (buffer[next] - previous);
        }
      }
    }
    this.read = live;
    this.phase = 0;
    this.resetClock();
  }

  measurement() {
    if (!this.stream) return undefined;
    const arrivals = this.arrivals;
    this.arrivals = [];
    const minimum = Number.isFinite(this.minimum) ? this.minimum : -1;
    this.minimum = Infinity;
    return {
      stream: this.stream,
      report: ++this.report,
      rate: sampleRate,
      frame: currentFrame,
      received: this.write / this.channels,
      consumed: this.read / this.channels,
      speedPpm: Math.round((this.speed / this.ratio - 1) * 1000000),
      targetPpm: Math.round(this.correction * 1000000),
      interruptions: this.interruptions,
      overflows: this.overflows,
      skippedFrames: this.skippedFrames,
      minimum,
      underrunFrame: this.underrunFrame,
      lastPacket: this.lastPacket,
      arrivals,
    };
  }

  process(inputs, outputs) {
    const [left, right] = outputs[0];
    this.elapsed += left.length;
    if (this.started) this.rendered += left.length;
    this.reportIn -= left.length;
    if (this.reportIn <= 0) {
      this.updateClock();
      this.port.postMessage({
        trace: this.measurement(),
        interruptions: this.interruptions,
        overflows: this.overflows,
        reserve: Math.round((this.prebuffer * 1000) / this.sourceRate),
        incoming:
          this.rendered > 0
            ? Math.round(
                (1000 * (this.write - this.reportStart)) /
                  (this.channels * this.rendered * this.ratio),
              )
            : '—',
        gap: Math.round(
          (Math.max(this.longestGap, this.started ? this.elapsed : 0) * 1000) / sampleRate,
        ),
      });
      this.reportIn += sampleRate;
    }
    let available = (this.write - this.read) / this.channels;
    if (!this.buffering && available < this.minimum) this.minimum = available;
    if (this.buffering && available < this.prebuffer) return true;
    const limit = this.network ? this.maxReserve : this.prebuffer + this.sourceRate * 0.04;
    if ((this.network || !this.started) && available > limit) {
      this.trimBacklog();
      available = this.prebuffer;
    }
    if (this.started && this.buffering) this.fadeIn = this.fadeFrames;
    if (!this.started) this.reportStart = this.write;
    this.started = true;
    this.buffering = false;
    // Ease toward the measured clock over half a second, without a step at the block edge.
    this.speed +=
      (this.ratio * (1 + this.correction) - this.speed) * (left.length / (sampleRate * 0.5));
    const speed = this.speed;
    const buffer = this.buffer;
    if (
      speed === 1 &&
      this.phase === 0 &&
      !this.fadeIn &&
      available > left.length + this.fadeFrames
    ) {
      // Native PCM is the common path. No interpolation, per-sample division or allocations.
      let offset = this.read % buffer.length;
      for (let i = 0; i < left.length; i++) {
        left[i] = buffer[offset++];
        right[i] = this.channels === 1 ? left[i] : buffer[offset++];
        if (offset === buffer.length) offset = 0;
      }
      this.read += left.length * this.channels;
      return true;
    }
    const required = Math.max(2, Math.ceil(speed)) * this.channels;
    for (let i = 0; i < left.length; i++) {
      if (this.write - this.read < required) {
        this.interruptions++;
        if (this.stream) this.underrunFrame = currentFrame + i;
        // Only the desktop WebRTC encoder adapts its reserve after an underrun.
        if (!this.network) {
          const headroom = Math.max(this.longestGap * this.ratio, this.sourceRate * 0.06);
          this.prebuffer = Math.min(this.maxReserve, this.prebuffer + Math.round(headroom));
        }
        this.buffering = true;
        this.resetClock();
        this.phase = 0;
        break;
      }
      const start = this.read % buffer.length;
      const next = (start + this.channels) % buffer.length;
      left[i] = buffer[start] + this.phase * (buffer[next] - buffer[start]);
      right[i] =
        this.channels === 1
          ? left[i]
          : buffer[start + 1] + this.phase * (buffer[next + 1] - buffer[start + 1]);
      // Fade the last few milliseconds to silence and ease back in after a real interruption.
      const remaining = (this.write - this.read) / this.channels - 1;
      if (remaining < this.fadeFrames * speed || this.fadeIn) {
        const gain = Math.min(
          1 - this.fadeIn / (this.fadeFrames + 1),
          remaining / (this.fadeFrames * speed),
        );
        left[i] *= gain;
        right[i] *= gain;
        if (this.fadeIn) this.fadeIn--;
      }
      this.phase += speed;
      const advance = Math.floor(this.phase);
      this.phase -= advance;
      this.read += advance * this.channels;
    }
    return true;
  }
}
registerProcessor('quest-output', QuestOutput);
