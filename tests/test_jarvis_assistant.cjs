const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const fs = require('node:fs');
const dom = new JSDOM(
  '<input id="assistantName" value="Mika"><canvas id="jarvisAssistant" aria-label="Jarvis"></canvas><audio id="speechPlayer"></audio><input id="avatarEnabled" type="checkbox" checked><input id="avatarLimitFps" type="checkbox" checked><p id="avatarState"></p>',
  { runScripts: 'outside-only' },
);
const w = dom.window,
  canvas = w.document.getElementById('jarvisAssistant'),
  audio = w.document.getElementById('speechPlayer');
Object.defineProperties(canvas, {
  clientWidth: { value: 300, configurable: true },
  clientHeight: { value: 400, configurable: true },
});
Object.defineProperty(w.document, 'hidden', { value: false });
Object.defineProperty(audio, 'paused', { value: true, configurable: true });
let frame,
  gradientCount = 0,
  bars = [];
const motion = { matches: false };
const arcs = [];
const labels = [];
const rotations = [];
const glowColors = [];
const ringColors = [];
let angle = 0;
let renderedArcs = 0;
w.OffscreenCanvas = class {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.paths = [];
  }
  getContext() {
    return {
      ...canvas.getContext(),
      arc: (x, y, radius, start, end) => {
        renderedArcs++;
        this.paths.push({ x, y, radius, start, end });
      },
    };
  }
};
w.matchMedia = () => motion;
w.requestAnimationFrame = (callback) => {
  frame = callback;
  return 1;
};
w.cancelAnimationFrame = () => {
  frame = null;
};
w.HlasResources = { active: false };
w.HlasJarvis = {};
w.HlasSpeech = { streamFrame: () => ({ clip: {}, time: 0.1, playing: true }) };
w.AvatarLipSync = { sample: () => 0.8, spectrum: () => Array(24).fill(0.5) };
canvas.getContext = () => ({
  setTransform() {},
  clearRect() {},
  save() {
    rotations.push(angle);
  },
  restore() {
    angle = rotations.pop();
  },
  translate() {},
  beginPath() {},
  scale() {},
  drawImage(image) {
    for (const path of image.paths) {
      arcs.push({ ...path, start: path.start + angle, end: path.end + angle });
    }
  },
  rotate(delta) {
    angle += delta;
  },
  rect() {},
  fill() {},
  fillText(text) {
    if (this.globalAlpha > 0) labels.push(text);
  },
  arc(x, y, radius, start, end) {
    if (this.globalAlpha > 0) arcs.push({ x, y, radius, start: start + angle, end: end + angle });
  },
  stroke() {
    if (rotations.length === 1) ringColors.push(this.strokeStyle);
  },
  createRadialGradient() {
    gradientCount++;
    return {
      addColorStop(offset, color) {
        if (offset === 0) glowColors.push(color);
      },
    };
  },
  fillRect(x, y, width, height) {
    if (x >= 0) bars.push({ x, y, width, height });
  },
});
w.eval(fs.readFileSync('web/jarvis-assistant.js', 'utf8'));
w.HlasJarvis.setActive(true);
const stream = {};
w.HlasJarvis.attachMicrophone(
  {
    state: 'running',
    createMediaStreamSource: () => ({ connect() {}, disconnect() {} }),
    createAnalyser: () => ({
      getByteFrequencyData(values) {
        values.fill(128);
      },
      disconnect() {},
    }),
  },
  stream,
);
frame(100);
const radius = 105;
const axis = 400 * (5 / 6);
assert.equal(gradientCount, 0, 'Microphone audio alone must not glow');
assert.ok(
  bars.some((bar) => bar.y === axis && bar.height > 0),
  'Input spectrum extends downward',
);
assert.ok(
  !bars.some((bar) => bar.y < axis && bar.height > 0),
  'Input cannot drive output spectrum',
);
frame(400);
assert.equal(gradientCount, 1, 'The startup light appears at 0.3 seconds');
assert.equal(arcs.length, 0);
frame(1100);
assert.ok(
  arcs.some((arc) => arc.radius === 223),
  'The outer rim appears first',
);
assert.ok(!arcs.some((arc) => arc.radius === 90));
frame(2100);
assert.deepEqual(labels, ['M.I.K.A']);
assert.ok(arcs.every((arc) => arc.x === 0 && arc.y === 0));
const coreStart = () => arcs.find((arc) => arc.radius === 90).start;
const initialAngle = coreStart();
const assembledArcs = renderedArcs;
assert.ok(assembledArcs > 0);
const assistantName = w.document.getElementById('assistantName');
assistantName.value = ' Jarvis ';
arcs.length = 0;
frame(3100);
assert.equal(renderedArcs, assembledArcs, 'Rotation reuses the pre-rendered dial');
assert.deepEqual(labels, ['M.I.K.A', 'J.A.R.V.I.S'], 'The dial follows live name changes');
assert.notEqual(coreStart(), initialAngle, 'The core rotates after assembly');
motion.matches = true;
w.HlasJarvis.setActive(false);
w.HlasJarvis.setActive(true);
arcs.length = labels.length = 0;
frame(3200);
assert.equal(renderedArcs, 2 * assembledArcs, 'Reactivation rebuilds released layers');
assert.deepEqual(labels, ['J.A.R.V.I.S'], 'Reduced motion skips startup');
assert.equal(coreStart(), initialAngle);
arcs.length = 0;
assistantName.value = '';
labels.length = 0;
frame(4200);
assert.deepEqual(labels, [], 'An explicitly empty name leaves the center blank');
assert.equal(coreStart(), initialAngle, 'Reduced motion freezes the dial');
Object.defineProperty(audio, 'paused', { value: false, configurable: true });
bars = [];
frame(4300);
assert.equal(gradientCount, 2, 'Assistant output creates a separate glow');
const left = Math.min(...bars.map((bar) => bar.x));
const right = Math.max(...bars.map((bar) => bar.x + bar.width));
assert.ok(Math.abs((left + right) / 2 - 150) < 0.01);
assert.ok(Math.abs((right - left) / (radius * 2) - 0.36) < 0.005);
assert.ok(bars.every((bar) => bar.height <= 0.048 * radius));
assert.ok(
  bars.some((bar) => bar.y < axis && bar.height > 0),
  'Output spectrum extends upward',
);
assert.ok(
  bars.some((bar) => bar.y === axis && bar.height > 0),
  'Input remains independent during output',
);
Object.defineProperty(canvas, 'clientWidth', { value: 900 });
const beforeResize = renderedArcs;
bars = [];
frame(4400);
assert.equal(renderedArcs, beforeResize + assembledArcs, 'Resizing rebuilds the dial');
assert.ok(
  bars.some((bar) => bar.y === axis),
  'Changing the dial radius keeps the spectrum axis fixed',
);
assert.ok(bars.every((bar) => Math.abs(bar.x - 450) <= 108 * 0.36));
assert.ok(bars.every((bar) => bar.height <= 108 * 0.048));
Object.defineProperty(canvas, 'clientHeight', { value: 600 });
bars = [];
frame(4500);
assert.ok(
  bars.some((bar) => bar.y === 500),
  'The axis stays one sixth of the view height from the bottom',
);
function speechEffects(now) {
  glowColors.length = ringColors.length = 0;
  bars = [];
  frame(now);
  const opacity = (color) => Number(color.slice(color.lastIndexOf(',') + 1, -1));
  return [...glowColors, ...ringColors].map(opacity);
}
const speaking = speechEffects(4600);
assert.equal(speaking.length, 4, 'Speech lights the center and three rings');
Object.defineProperty(audio, 'paused', { value: true, configurable: true });
assert.deepEqual(speechEffects(4700), speaking, 'Short pauses preserve the brightness');
assert.ok(
  bars.every((bar) => bar.y >= 500),
  'The spectrum stops immediately with playback',
);
const fading = speechEffects(5270);
assert.equal(fading.length, speaking.length);
fading.forEach((value, i) => assert.ok(Math.abs(value - speaking[i] / 2) < 1e-6));
assert.deepEqual(speechEffects(5850), [], 'The glow and rings fade out completely');
Object.defineProperty(audio, 'paused', { value: false, configurable: true });
assert.deepEqual(speechEffects(5950), speaking, 'Speech lights up immediately');
w.HlasJarvis.setActive(false);
assert.equal(frame, null);
Object.defineProperty(audio, 'paused', { value: true, configurable: true });
w.HlasJarvis.setActive(true);
assert.deepEqual(speechEffects(6050), [], 'Reactivation clears the previous speech glow');
const beforeTheme = renderedArcs;
w.document.documentElement.style.setProperty('--hue', '42');
frame(6150);
assert.equal(renderedArcs, beforeTheme + assembledArcs, 'A theme change recolors the dial');
w.devicePixelRatio = 2;
frame(6250);
assert.equal(renderedArcs, beforeTheme + 2 * assembledArcs, 'A density change rescales the dial');
w.HlasJarvis.setActive(false);
dom.window.close();
console.log('OK: independent Jarvis input/output spectrum and output-only glow.');
