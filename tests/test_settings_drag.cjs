const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const html = fs
  .readFileSync('web/index.html', 'utf8')
  .replace('<body>', '<body class="conversation-page">');
const dom = new JSDOM(html, {
  url: 'http://127.0.0.1:8765/conversation',
  runScripts: 'outside-only',
});
const w = dom.window,
  d = w.document;
w.eval(fs.readFileSync('web/conversation.js', 'utf8'));
const dialog = d.getElementById('conversationSettings'),
  heading = dialog.querySelector('.settings-heading');
w.innerWidth = 1400;
w.innerHeight = 1000;
dialog.getBoundingClientRect = () => ({
  left: dialog.style.left === '' ? 310 : parseFloat(dialog.style.left),
  top: dialog.style.top === '' ? 50 : parseFloat(dialog.style.top),
  width: 780,
  height: 900,
});
dialog.showModal = () => dialog.setAttribute('open', '');
dialog.close = () => {
  dialog.removeAttribute('open');
  dialog.dispatchEvent(new w.Event('close'));
};
let captured = null;
heading.setPointerCapture = (id) => {
  captured = id;
};
heading.hasPointerCapture = (id) => id === captured;
heading.releasePointerCapture = () => {
  captured = null;
};
function pointer(target, type, x, y, { id = 1, button = 0 } = {}) {
  const event = new w.MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button,
  });
  Object.defineProperty(event, 'pointerId', { value: id });
  target.dispatchEvent(event);
}
d.getElementById('openSettings').click();
pointer(heading, 'pointerdown', 400, 70);
assert.equal(captured, 1);
pointer(w, 'pointermove', 600, 90);
assert.equal(dialog.style.left, '510px');
assert.equal(dialog.style.top, '70px');
assert.equal(dialog.style.margin, '0px');
pointer(w, 'pointermove', 900, 90, { id: 2 });
assert.equal(dialog.style.left, '510px', 'Ignore another pointer');
pointer(w, 'pointermove', 2000, 2000);
assert.equal(dialog.style.left, '620px');
assert.equal(dialog.style.top, '100px');
pointer(w, 'pointerup', 2000, 2000);
assert.equal(captured, null);
assert.equal(heading.classList.contains('dragging'), false);
pointer(w, 'pointermove', 100, 100);
assert.equal(dialog.style.left, '620px', 'Stop moving after release');
pointer(d.getElementById('closeSettings'), 'pointerdown', 100, 100);
assert.equal(captured, null, 'Close button must not start a drag');
pointer(heading, 'pointerdown', 100, 100, { button: 2 });
assert.equal(captured, null, 'Ignore right button');
pointer(heading, 'pointerdown', 100, 100);
pointer(w, 'pointermove', -2000, -2000);
assert.equal(dialog.style.left, '0px');
assert.equal(dialog.style.top, '0px');
pointer(w, 'pointercancel', 0, 0);
assert.equal(captured, null);
d.getElementById('closeSettings').click();
d.getElementById('openSettings').click();
pointer(heading, 'pointerdown', 100, 100);
pointer(w, 'pointermove', 400, 100);
w.innerWidth = 900;
w.innerHeight = 920;
w.dispatchEvent(new w.Event('resize'));
assert.equal(dialog.style.left, '120px', 'Reclamp on viewport resize');
assert.equal(captured, null);
pointer(heading, 'pointerdown', 100, 100);
dialog.close();
assert.equal(captured, null, 'Closing cancels drag');
assert.equal(d.getElementById('avatarSettings'), null, 'Avatar uses the shared settings dialog');
dom.window.close();
console.log(
  'OK: settings header drag, viewport bounds, pointer capture/cancel, resize, reopen and button exclusion.',
);
