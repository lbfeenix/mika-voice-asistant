const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const elements = new Map();
const document = {
  getElementById(id) {
    if (!elements.has(id))
      elements.set(id, {
        value: '',
        disabled: false,
        className: '',
        textContent: '',
        addEventListener() {},
      });
    return elements.get(id);
  },
};
const context = vm.createContext({
  document,
  navigator: {},
  window: { addEventListener() {}, dispatchEvent() {} },
  CustomEvent: function (type, options) {
    this.type = type;
    this.detail = options.detail;
  },
  Blob,
  URL,
  console,
});
vm.runInContext(fs.readFileSync('web/app.js', 'utf8'), context);
assert.equal(vm.runInContext("wer('Žluťoučký kůň.', 'žluťoučký KŮŇ!')", context), 0);
assert.equal(vm.runInContext("wer('ahoj Petře', 'ahoj Pavle')", context), 50);
assert.equal(vm.runInContext("wer('', 'ahoj')", context), null);
(async () => {
  const blob = vm.runInContext('makeWav(new Float32Array([-1,0,1]))', context);
  const view = new DataView(await blob.arrayBuffer());
  assert.equal(view.getUint32(24, true), 16000);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(40, true), 6);
  assert.equal(view.getInt16(44, true), -32768);
  assert.equal(view.getInt16(46, true), 0);
  assert.equal(view.getInt16(48, true), 32767);
  console.log('OK: Czech WER normalization and PCM WAV encoding.');
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
