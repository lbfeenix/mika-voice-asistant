import * as ort from '/vendor/vad/ort.wasm.min.mjs';

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL('/vendor/vad/', self.location.href).href;

// Silero v5 consumes 32 ms at 16 kHz plus 4 ms of context from the previous frame.
const samples = new Float32Array(64 + 512);
const input = new ort.Tensor('float32', samples, [1, samples.length]);
const sr = new ort.Tensor('int64', [16000n]);
let state;

function reset() {
  samples.fill(0);
  state = new ort.Tensor('float32', new Float32Array(256), [2, 1, 128]);
}

function resample(audio) {
  samples.copyWithin(0, 512);
  const scale = audio.length / 512;
  for (let i = 0; i < 512; i++) {
    const start = i * scale;
    const end = (i + 1) * scale;
    let sum = 0;
    for (let j = Math.floor(start); j < end; j++) {
      sum += audio[j] * (Math.min(j + 1, end) - Math.max(j, start));
    }
    samples[64 + i] = sum / scale;
  }
}

self.onmessage = async ({ data: port }) => {
  try {
    const session = await ort.InferenceSession.create('/vendor/vad/silero_vad_v5.onnx', {
      executionProviders: ['wasm'],
    });
    // The audio thread sends one frame at a time to keep recurrent state in order.
    port.onmessage = async ({ data }) => {
      try {
        if (data.reset) reset();
        resample(data.audio);
        const result = await session.run({ input, state, sr });
        state = result.stateN;
        const probability = result.output.data[0];
        if (!Number.isFinite(probability)) throw new Error('Invalid speech probability.');
        port.postMessage(probability);
      } catch (error) {
        self.postMessage(error.message);
      }
    };
  } catch (error) {
    self.postMessage(error.message);
  }
};
