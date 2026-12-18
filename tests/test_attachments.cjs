const readPageHtml = require('./page-fixture.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  { JSDOM } = require('jsdom');
const dom = new JSDOM(readPageHtml(), {
  url: 'http://127.0.0.1:8765/',
  runScripts: 'outside-only',
});
const w = dom.window,
  el = (id) => w.document.getElementById(id),
  sent = [];
const NativeDate = w.Date;
w.Date = class extends NativeDate {
  constructor() {
    super('2026-11-05T23:30:00Z');
  }
  getTimezoneOffset() {
    return -840;
  }
};
w.Intl.DateTimeFormat = () => ({ resolvedOptions: () => ({ timeZone: 'Pacific/Kiritimati' }) });
w.setTimeout = () => 1;
w.clearTimeout = () => {};
let state = {
  phase: 'idle',
  turn: 0,
  history: [],
  question: '',
  text: '',
  conversation_id: 'test-chat',
};
w.fetch = async (path, options = {}) => {
  let data;
  if (path === '/api/app')
    data = {
      csrf: 'test',
      auth: { connected: true, plan_enabled: true, active: 'test', revision: 1, accounts: [] },
    };
  else if (path === '/api/chat/models') data = { models: [{ id: 'test', name: 'Test' }] };
  else if (path === '/api/chat/status') data = state;
  else if (path === '/api/chat/send') {
    const body = JSON.parse(options.body);
    sent.push(body);
    state = {
      ...state,
      phase: 'done',
      turn: state.turn + 1,
      history: [{ role: 'assistant', content: 'Hotovo.' }],
      saved_messages: [
        {
          role: 'user',
          content: 'Přečti soubor',
          attachments: [{ id: 'file-1', name: 'poznámka.txt' }],
        },
        { role: 'assistant', content: 'Hotovo.' },
      ],
    };
    data = { accepted: true, turn: state.turn };
  } else throw new Error('Unexpected ' + path);
  return { ok: true, json: async () => data };
};
const settle = async () => {
  for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r));
};
(async () => {
  w.eval(fs.readFileSync('web/time.js', 'utf8'));
  w.eval(fs.readFileSync('web/attachments.js', 'utf8'));
  w.eval(fs.readFileSync('web/chat.js', 'utf8'));
  await settle();
  assert.equal(el('sendQuestion').disabled, true);
  const select = (files) => {
    Object.defineProperty(el('attachFiles'), 'files', { value: files, configurable: true });
    el('attachFiles').onchange();
  };
  select([new w.File(['Český obsah'], 'poznámka.txt', { type: 'text/plain' })]);
  assert.equal(w.HlasAttachments.hasFiles(), true);
  assert.equal(el('sendQuestion').disabled, false, 'Attachment-only questions must be allowed');
  await el('sendQuestion').onclick();
  await settle();
  assert.equal(Buffer.from(sent[0].attachments[0].data, 'base64').toString(), 'Český obsah');
  assert.equal(sent[0].client_clock.utc, '2026-11-05T23:30:00.000Z');
  assert.equal(sent[0].client_clock.offset_minutes, 840);
  assert.equal(sent[0].client_clock.timezone, 'Pacific/Kiritimati');
  assert.equal(sent[0].location, null, 'Clock must be sent even without location');
  assert.equal(w.HlasAttachments.hasFiles(), false, 'Clear selected files only after acceptance');
  assert.ok(el('chatMessages').querySelector('.message-attachments a').href.endsWith('id=file-1'));
  select([new w.File(['abc'], 'bad.exe')]);
  assert.equal(w.HlasAttachments.hasFiles(), false);
  select([new w.File(['x'], 'again.txt')]);
  el('attachmentList').querySelector('button').click();
  assert.equal(w.HlasAttachments.hasFiles(), false);
  select([new w.File(['x'], 'draft.txt')]);
  w.dispatchEvent(new w.CustomEvent('hlas:chat-view', { detail: { id: 'different-chat' } }));
  assert.equal(w.HlasAttachments.hasFiles(), false);
  const limits = { attachmentMaxFiles: 1, attachmentMaxFileMiB: 3, attachmentMaxTotalMiB: 3 };
  w.HlasSettings = { get: (key) => limits[key] };
  w.dispatchEvent(new w.CustomEvent('hlas:runtime-settings'));
  assert.match(el('attachmentLimits').textContent, /1 files, 3 MiB/);
  select([new w.File(['a'], 'a.txt'), new w.File(['b'], 'b.txt')]);
  assert.equal(w.HlasAttachments.hasFiles(), false, 'Configured file count is enforced locally');
  select([new w.File([new Uint8Array(2 * 1048576)], 'large.pdf')]);
  assert.equal(w.HlasAttachments.hasFiles(), true, 'Configured file sizes are used locally');
  w.HlasAttachments.clear();
  limits.attachmentMaxFileMiB = 1;
  select([new w.File([new Uint8Array(2 * 1048576)], 'large.pdf')]);
  assert.equal(w.HlasAttachments.hasFiles(), false, 'A lowered file limit rejects a larger file');
  dom.window.close();
  console.log(
    'OK: browser clock without location, file selection/encoding, attachment-only send, history links, validation and draft cleanup.',
  );
})().catch((e) => {
  dom.window.close();
  console.error(e);
  process.exitCode = 1;
});
