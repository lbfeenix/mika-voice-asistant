const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  vm = require('node:vm');
(async () => {
  const source = fs.readFileSync('web/avatar.js', 'utf8');
  const block = source.slice(
    source.search(/^\s*const emojiStream\s*=/m),
    source.search(/^\s*const face\s*=\s*el\('avatarEmotions'\)/m),
  );
  let busy = false,
    count = 0,
    clears = 0;
  const context = vm.createContext({
    streamed: null,
    faceCues: [{ animation: 'system-wake', at: 0 }],
    player: { currentTime: 0.1, src: 'clip', paused: false },
    clipUrl: 'clip',
    clip: { duration: 4 },
    playing: true,
    emojiMotion: false,
    emojiPending: false,
    playedEmojiCues: new Set(),
    clipVersion: 1,
    active: () => true,
    vrm: {},
    now: 100,
    manualUntil: 0,
    gestureTime: () => 0.1,
    gestures: { sample: () => busy, clear: () => clears++ },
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
  vm.runInContext(`{${block}}`, context);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(count, 1);
  vm.runInContext(`{${block}}`, context);
  assert.equal(count, 1, 'A cue runs once across frames');
  context.playedEmojiCues.clear();
  busy = true;
  vm.runInContext(`{${block}}`, context);
  busy = false;
  vm.runInContext(`{${block}}`, context);
  assert.equal(count, 1, 'Busy cue is skipped permanently');
  context.playing = false;
  vm.runInContext(`{${block}}`, context);
  assert.equal(clears, 1, 'Pause clears the owned animation');
  console.log('OK: actual emoji playback schedules once, skips busy avatars and stops on pause.');
})();
