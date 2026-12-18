const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const registry = new Map();
class Processor {
  constructor() {
    this.messages = [];
    this.port = { postMessage: (message) => this.messages.push(structuredClone(message)) };
  }
}
const context = vm.createContext({
  AudioWorkletProcessor: Processor,
  sampleRate: 16000,
  registerProcessor: (name, type) => registry.set(name, type),
});
vm.runInContext(fs.readFileSync('web/recorder.js', 'utf8'), context);
const Segmenter = registry.get('voice-segmenter');
const signal = new Float32Array(160).fill(0.1),
  silence = new Float32Array(160);
function frames(node, seconds, block) {
  for (let i = 0; i < seconds * 100; i++) node.process([[block]]);
}
function enable(node, value = true) {
  node.port.onmessage({ data: { type: 'enable', value } });
}
const node = new Segmenter();
enable(node);
frames(node, 0.3, silence);
frames(node, 0.7, signal);
frames(node, 1.5, silence);
assert.equal(
  node.messages.filter((message) => message.type === 'segment').length,
  0,
  'Default pause is two seconds',
);
frames(node, 0.6, silence);
let segments = node.messages.filter((message) => message.type === 'segment');
assert.equal(segments.length, 1);
const pcm = segments[0].blocks.flatMap((block) => Array.from(block));
assert.ok(pcm.length >= 16000 * 2);
assert.ok(
  pcm.filter((v) => v > 0.05).length >= 16000 * 0.69,
  'Speech onset must be retained in pre-roll',
);
assert.ok(
  pcm.findIndex((v) => v > 0.05) > 16000 * 0.2,
  'Pre-roll must include silence before voice',
);

// Longer onset rejects a noise burst; extra pre-roll still retains its audio.
const tuned = new Segmenter();
tuned.port.onmessage({
  data: {
    type: 'configure',
    threshold: -42,
    silenceMs: 500,
    preRollMs: 900,
    startMs: 300,
    continuationMs: 250,
  },
});
enable(tuned);
frames(tuned, 0.6, silence);
frames(tuned, 0.2, signal);
assert.equal(tuned.active, false, 'Custom onset must reject a 200 ms sound');
frames(tuned, 0.11, signal);
assert.equal(tuned.active, true);
frames(tuned, 0.4, silence);
frames(tuned, 0.15, signal);
frames(tuned, 0.01, silence);
assert.equal(
  tuned.messages.filter((m) => m.type === 'segment').length,
  1,
  'Sub-threshold continuation does not restart the pause',
);
const tunedPcm = tuned.messages
  .find((m) => m.type === 'segment')
  .blocks.flatMap((b) => Array.from(b));
assert.ok(
  tunedPcm.findIndex((v) => v > 0.05) > 16000 * 0.55,
  'Configured pre-roll retains earlier silence',
);
frames(node, 1, signal);
frames(node, 2, silence);
assert.equal(
  node.messages.filter((m) => m.type === 'segment').length,
  2,
  'Continued speech produces a cumulative replacement snapshot',
);
segments = node.messages.filter((m) => m.type === 'segment');
assert.ok(segments[1].blocks.length > segments[0].blocks.length);
assert.deepEqual(
  segments[1].blocks.slice(0, segments[0].blocks.length),
  segments[0].blocks,
  'Keep every original audio block',
);
node.port.onmessage({ data: { type: 'finalize', id: segments[0].id } });
assert.equal(node.messages.at(-1).valid, false, 'Old text cannot be committed after continuation');
node.port.onmessage({ data: { type: 'finalize', id: segments[1].id } });
assert.equal(node.messages.at(-1).valid, true);
assert.equal(node.blocks.length, 0, 'Release accumulated audio after committing');
const short = new Segmenter();
enable(short);
frames(short, 0.08, signal);
frames(short, 2, silence);
assert.equal(
  short.messages.filter((m) => m.type === 'segment').length,
  0,
  'Reject short noise spike',
);
const interrupted = new Segmenter();
enable(interrupted);
frames(interrupted, 0.5, signal);
enable(interrupted, false);
frames(interrupted, 2, silence);
assert.equal(
  interrupted.messages.filter((m) => m.type === 'segment').length,
  0,
  'Discard partially captured speech when assistant starts',
);
const long = new Segmenter();
enable(long);
frames(long, 56, signal);
assert.equal(long.messages.find((m) => m.type === 'segment').limit, true);
console.log(
  'OK: pause segmentation, pre-roll, spike rejection, output gating, cumulative snapshots and recording limit.',
);

const clicks = new Segmenter();
enable(clicks);
frames(clicks, 0.7, signal);
for (let i = 0; i < 5; i++) {
  frames(clicks, 0.38, silence);
  frames(clicks, 0.02, signal);
}
frames(clicks, 0.05, silence);
assert.equal(
  clicks.messages.filter((message) => message.type === 'segment').length,
  1,
  'Repeated short clicks must not indefinitely postpone the end of an utterance',
);
const continued = new Segmenter();
enable(continued);
frames(continued, 0.7, signal);
frames(continued, 1.5, silence);
frames(continued, 0.4, signal);
frames(continued, 1, silence);
assert.equal(
  continued.messages.filter((message) => message.type === 'segment').length,
  0,
  'Real continued speech restarts the silence interval',
);
frames(continued, 1.05, silence);
assert.equal(continued.messages.filter((message) => message.type === 'segment').length, 1);
console.log(
  'OK: short sound spikes do not reset the pause, sustained speech still extends the utterance.',
);

// Test finalization on the audio thread, including an onset whose notification
// has not yet reached the controller when the HTTP result finishes.
const race = new Segmenter();
enable(race);
frames(race, 0.7, signal);
frames(race, 2, silence);
const first = race.snapshot;
frames(race, 0.06, signal);
race.port.onmessage({ data: { type: 'finalize', id: first } });
assert.equal(
  race.messages.filter((m) => m.type === 'finalized').length,
  0,
  'Wait for a possible onset to resolve',
);
frames(race, 0.07, signal);
assert.equal(race.messages.at(-1).type, 'finalized');
assert.equal(race.messages.at(-1).valid, false, 'Confirmed continuation invalidates pending text');
frames(race, 2, silence);
frames(race, 0.4, signal);
frames(race, 2, silence);
frames(race, 0.4, signal);
frames(race, 2, silence);
assert.equal(
  race.messages.filter((m) => m.type === 'segment').length,
  4,
  'Allow three consecutive continuations',
);
const latest = race.snapshot;
frames(race, 0.02, signal);
race.port.onmessage({ data: { type: 'finalize', id: latest } });
frames(race, 0.01, silence);
assert.equal(race.messages.at(-1).valid, true, 'A short click does not invalidate the transcript');

const bounded = new Segmenter();
enable(bounded);
for (let i = 0; i < 25; i++) {
  frames(bounded, 0.3, signal);
  frames(bounded, 2, silence);
}
const boundedClips = bounded.messages.filter((m) => m.type === 'segment');
assert.ok(
  bounded.messages.some(
    (m) => m.type === 'level' && m.recordingSeconds >= 45 && m.recordingSeconds < 46,
  ),
  'Report the cumulative audio duration before the limit',
);
assert.equal(
  boundedClips.at(-1).limit,
  true,
  'The cumulative recording shares the 55-second limit',
);
assert.ok(boundedClips.at(-1).blocks.reduce((sum, b) => sum + b.length, 0) <= 16000 * 55 + 160);
const frozenCount = boundedClips.length;
frames(bounded, 4, signal);
assert.equal(
  bounded.messages.filter((m) => m.type === 'segment').length,
  frozenCount,
  'Freeze at the limit without queuing more audio',
);
bounded.port.onmessage({ data: { type: 'finalize', id: bounded.snapshot } });
frames(bounded, 0.7, signal);
frames(bounded, 2, silence);
assert.equal(
  bounded.messages.filter((m) => m.type === 'segment').length,
  frozenCount + 1,
  'Capture can restart after handling the limit',
);
console.log(
  'OK: audio-thread finalization, onset races, repeated continuation, clicks and cumulative duration bound.',
);

const fast = new Segmenter();
enable(fast);
fast.port.onmessage({ data: { type: 'configure', threshold: -42, silenceMs: 1000 } });
frames(fast, 0.7, signal);
frames(fast, 0.99, silence);
assert.equal(fast.messages.filter((m) => m.type === 'segment').length, 0);
frames(fast, 0.01, silence);
assert.equal(
  fast.messages.filter((m) => m.type === 'segment').length,
  1,
  'Keep the configured one-second pause',
);
frames(fast, 1, silence);
assert.equal(
  fast.messages.filter((m) => m.type === 'segment').length,
  1,
  'Do not repeatedly submit unchanged silence',
);
fast.port.onmessage({ data: { type: 'finalize', id: fast.snapshot } });
assert.equal(fast.messages.at(-1).valid, true, 'Commit immediately when speech has not resumed');
console.log('OK: one-second endpoint without an extra fixed confirmation delay.');

const startPause = new Segmenter();
startPause.port.onmessage({ data: { type: 'configure', threshold: -42, silenceMs: 1000 } });
startPause.port.onmessage({ data: { type: 'start-silence', value: 2000 } });
enable(startPause);
frames(startPause, 1, silence);
frames(startPause, 0.7, signal);
assert.equal(startPause.active, false, 'Speech following a short pause is ignored');
frames(startPause, 2, silence);
frames(startPause, 0.7, signal);
assert.equal(startPause.active, true, 'Speech following the required pause starts recording');
frames(startPause, 1, silence);
assert.equal(startPause.messages.filter((m) => m.type === 'segment').length, 1);
startPause.port.onmessage({ data: { type: 'finalize', id: startPause.snapshot } });
frames(startPause, 0.99, silence);
frames(startPause, 0.5, signal);
assert.equal(startPause.active, false, 'A finalized segment preserves the elapsed silence');
frames(startPause, 2, silence);
frames(startPause, 0.7, signal);
assert.equal(startPause.active, true);
frames(startPause, 1, silence);
startPause.port.onmessage({ data: { type: 'finalize', id: startPause.snapshot } });
frames(startPause, 1, silence);
frames(startPause, 0.7, signal);
assert.equal(startPause.active, true, 'Silence before and after finalization counts together');
frames(startPause, 1, silence);
startPause.port.onmessage({ data: { type: 'finalize', id: startPause.snapshot } });
startPause.port.onmessage({ data: { type: 'start-silence', value: 0 } });
frames(startPause, 0.7, signal);
assert.equal(startPause.active, true, 'An open conversation does not require the initial pause');
