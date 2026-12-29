import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync('web/avatar.js', 'utf8');
const active = source.slice(
  source.indexOf('const canRender ='),
  source.indexOf('const renderLoop ='),
);
const playback = source.slice(
  source.indexOf('async function playEventAnimations('),
  source.indexOf('window.HlasAvatarReactions ='),
);
const context = vm.createContext({ assert });
await vm.runInContext(
  `(async () => {
    let visible = true, failed = false, resourceContextLost = false, systemAvatar = false, enabled = true, played = 0, waited = 0;
    const document = { hidden: false, hasFocus: () => false };
    const window = {};
    const el = () => ({ checked: enabled });
    ${active}
    const gestureTime = () => 0;
    const vrmaUI = {
      ready: true,
      busy: false,
      findItem: () => ({ duration: 2, rules: {} }),
      play: async () => { played++; return true; },
    };
    const setTimeout = (callback) => {
      waited++;
      document.hidden = true;
      callback();
    };
    ${playback}
    assert.equal(active(), true, 'An unfocused visible window remains active');
    document.hidden = true;
    assert.equal(active(), false);
    assert.equal(await playEventAnimations(['wave']), true);
    assert.equal(played, 0, 'Hidden voice reactions skip motion without a rejection');
    document.hidden = false;
    visible = false;
    assert.equal(await playEventAnimations(['wave']), true);
    assert.equal(played, 0);
    visible = true;
    assert.equal(await playEventAnimations(['wave', 'nod']), true);
    assert.equal(played, 1, 'Hiding during a sequence skips the remaining animations');
    assert.equal(waited, 1);
  })()`,
  context,
);
console.log(
  'OK: visibility ignores focus and hidden reactions skip motion without rejection speech.',
);
