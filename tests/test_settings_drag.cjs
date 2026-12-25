const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const html = readPageHtml();
const dom = new JSDOM(html, {
  url: 'http://127.0.0.1:8765/conversation',
  runScripts: 'outside-only',
});
const w = dom.window,
  d = w.document;
readPageHtml.loadDialogs(w);
w.eval(fs.readFileSync('web/conversation.js', 'utf8'));
const dialog = d.getElementById('conversationSettings'),
  heading = dialog.querySelector('[data-dialog-handle]');
for (const popup of [
  ...d.querySelectorAll('dialog'),
  d.getElementById('deleteConfirmationTemplate').content.querySelector('dialog'),
]) {
  const header = popup.querySelector(':scope > .popup-heading');
  assert.ok(header?.querySelector('h2'), popup.id || 'Deletion confirmation template');
  assert.equal(header.hasAttribute('data-dialog-handle'), popup.hasAttribute('data-popup'));
  if (popup.hasAttribute('data-popup')) {
    const close = header.querySelector('button.secondary.popup-close.header-icon');
    assert.equal(close.textContent.trim(), '');
    assert.equal(close.title, 'Close');
    assert.equal(close.getAttribute('aria-label'), 'Close');
    assert.ok(close.querySelector('.ph-light.ph-x[aria-hidden="true"]'));
  }
}
w.innerWidth = 1400;
w.innerHeight = 1000;
dialog.getBoundingClientRect = () => ({
  left: dialog.style.left === '' ? 310 : parseFloat(dialog.style.left),
  top: dialog.style.top === '' ? 50 : parseFloat(dialog.style.top),
  width: 780,
  height: 900,
});
function mockClose(dialog) {
  dialog.close = () => {
    dialog.removeAttribute('open');
    dialog.dispatchEvent(new w.Event('close'));
  };
}
mockClose(dialog);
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
assert.equal(d.getElementById('openSettings').getAttribute('aria-expanded'), 'true');
d.getElementById('openSettings').click();
assert.equal(dialog.open, false, 'Clicking the settings launcher again closes the window');
assert.equal(d.getElementById('openSettings').getAttribute('aria-expanded'), 'false');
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

w.fetch = () => new Promise(() => {});
w.eval(fs.readFileSync('web/help.js', 'utf8'));
const help = d.getElementById('helpDialog');
mockClose(help);
help.getBoundingClientRect = () => ({ left: 150, top: 60, width: 600, height: 800 });
d.getElementById('openSettings').click();
d.getElementById('openHelp').click();
pointer(help.querySelector('[data-dialog-handle]'), 'pointerdown', 200, 80);
pointer(w, 'pointermove', 300, 100);
pointer(w, 'pointerup', 300, 100);
assert.equal(help.style.left, '250px');
assert.equal(help.style.top, '80px');

function escape(target) {
  target.dispatchEvent(
    new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
  );
}
d.getElementById('question').focus();
escape(d.activeElement);
assert.ok(help.open && dialog.open, 'Keep both dialogs open while editing the chat input');
d.getElementById('closeSettings').focus();
assert.ok(Number(dialog.style.zIndex) > Number(help.style.zIndex), 'Interacting raises a popup');
d.getElementById('closeHelp').focus();
escape(d.activeElement);
assert.ok(!help.open && dialog.open, 'Close only the uppermost non-modal dialog');
assert.equal(d.getElementById('openHelp').getAttribute('aria-expanded'), 'false');
const number = d.createElement('input');
number.type = 'number';
dialog.append(number);
number.focus();
escape(number);
assert.ok(dialog.open, 'Keep settings open while editing a number');
d.getElementById('closeSettings').focus();
escape(d.activeElement);
assert.equal(dialog.open, false);

const work = d.getElementById('cameraPhotoDialog');
work.setAttribute('open', '');
d.getElementById('dictationPanel').hidden = false;
const dictation = d.getElementById('dictationText');
let workCanceled = false;
work.addEventListener('cancel', () => (workCanceled = true));
const cancel = () => work.dispatchEvent(new w.Event('cancel', { cancelable: true }));
dictation.focus();
assert.equal(cancel(), false);
assert.equal(workCanceled, false, "Editing prevents the modal dialog's cancel handler");
d.getElementById('work-close').focus();
assert.equal(cancel(), true);
assert.equal(workCanceled, true);

dom.window.close();
console.log(
  'OK: settings and help drag, viewport bounds, pointer capture, and Escape outside editable fields.',
);
