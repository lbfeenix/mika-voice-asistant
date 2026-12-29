const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  vm = require('node:vm');
(async () => {
  const { AvatarPerformance } = await import('../web/avatar-performance.mjs');
  require('../web/lip-sync.js');
  const actor = new AvatarPerformance();
  actor.bind({}, {});
  const source = fs.readFileSync('web/avatar.js', 'utf8');
  const block = source.slice(
    source.indexOf('const version = clipVersion;'),
    source.indexOf('musicStatus(music.reason);'),
  );
  let count = 0,
    clears = 0;
  const context = vm.createContext({
    actor,
    window: {
      AvatarExpressions: require('../web/expressions.js'),
      AvatarLipSync: globalThis.AvatarLipSync,
    },
    dt: 0.05,
    gesture: null,
    music: {},
    el: () => ({ checked: true }),
    faceCues: [{ animation: 'system-wake', at: 0 }],
    player: { currentTime: 0.1, src: 'clip', paused: false, readyState: 4 },
    clipUrl: 'clip',
    clip: { duration: 4, step: 0.1, frames: [0, 0.75] },
    clipVersion: 1,
    active: () => true,
    vrm: {},
    now: 100,
    manualUntil: 0,
    gestureTime: () => 0.1,
    gestures: { clear: () => clears++ },
    importedMotion: { playing: false, clear() {} },
    demo: { startTime: null },
    dance: { running: false, enabled: false },
    vrmaUI: {
      busy: false,
      findItem: (id) => ({ id }),
      play: async (item, options) => {
        assert.equal(options.valid(), true);
        count++;
        return true;
      },
    },
  });
  vm.runInContext(
    source.slice(source.indexOf('function speechFrame()'), source.indexOf('// Decode only')),
    context,
  );
  const frame = () => vm.runInContext(`{ const speech = speechFrame(); ${block} }`, context);
  assert.equal(context.window.HlasAvatarSpeech().mouth, 0.75);
  frame();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(count, 1);
  frame();
  assert.equal(count, 1, 'A cue runs once across frames');
  actor.startSpeech();
  context.gesture = {};
  frame();
  context.gesture = null;
  frame();
  assert.equal(count, 1, 'Busy cue is skipped permanently');
  context.player.paused = true;
  assert.equal(context.window.HlasAvatarSpeech(), null);
  frame();
  assert.equal(clears, 1, 'Pause clears the owned animation');
  console.log('OK: actual emoji playback schedules once, skips busy avatars and stops on pause.');
})();
