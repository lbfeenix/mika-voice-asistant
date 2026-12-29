// Capture only the section between a trigger press and release.
class QuestMicrophone extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = null;
    this.port.onmessage = ({ data }) => {
      if (data === 'start') {
        this.samples = new Float32Array(sampleRate * 60);
        this.length = 0;
      } else if (data === 'stop' && this.samples) {
        this.finish();
      } else {
        this.samples = null;
      }
    };
  }
  finish() {
    const data = this.samples.slice(0, this.length);
    this.samples = null;
    this.port.postMessage(data, [data.buffer]);
  }
  process(inputs) {
    const frames = inputs[0]?.[0];
    if (this.samples && frames) {
      const count = Math.min(frames.length, this.samples.length - this.length);
      this.samples.set(frames.subarray(0, count), this.length);
      this.length += count;
      if (this.length === this.samples.length) this.finish();
    }
    return true;
  }
}
registerProcessor('quest-microphone', QuestMicrophone);
