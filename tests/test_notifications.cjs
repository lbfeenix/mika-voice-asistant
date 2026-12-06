const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const { loadDialogs } = require('./page-fixture.cjs');

(async () => {
  const dom = new JSDOM(fs.readFileSync('web/index.html', 'utf8'), {
    runScripts: 'outside-only',
  });
  const w = dom.window,
    d = w.document,
    requests = [];
  let unread = 2;
  const first = {
    id: 2,
    text: '<img src=x onerror=alert(1)>',
    firedAt: '2026-11-16T12:00:00Z',
    readAt: null,
  };
  const second = { id: 1, text: 'Older reminder', firedAt: '2026-11-15T12:00:00Z', readAt: null };
  w.HlasSettings = { get: () => 'en' };
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new w.Event('close'));
  };
  loadDialogs(w);
  w.fetch = async (url, options = {}) => {
    requests.push({ url, options });
    if (options.body) {
      assert.equal(options.headers['X-Local-Token'], 'token');
      assert.deepEqual(JSON.parse(options.body), { action: 'read', id: 2 });
      unread = 1;
      return { ok: true, json: async () => ({ summary: { latest: 2, unread } }) };
    }
    const older = url.includes('?before=2');
    return {
      ok: true,
      json: async () => ({
        items: [older ? second : first],
        nextCursor: older ? null : 2,
        summary: { latest: 2, unread },
        csrf: 'token',
      }),
    };
  };
  const settle = async () => {
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
  };
  w.eval(fs.readFileSync('web/notifications.js', 'utf8'));
  await settle();
  assert.equal(d.querySelector('.notification-count').textContent, '2');
  assert.equal(d.querySelector('#notificationCenter img'), null, 'User content stays plain text');
  const opener = d.getElementById('openNotifications');
  const panel = d.getElementById('notificationCenter');
  opener.click();
  assert.equal(opener.getAttribute('aria-expanded'), 'true');
  opener.click();
  assert.equal(panel.open, false, 'Clicking Notifications again closes the window');
  assert.equal(opener.getAttribute('aria-expanded'), 'false');
  opener.click();
  await settle();
  assert.equal(unread, 2, 'Opening history does not mark it read');
  d.querySelector('.notification-more').click();
  await settle();
  assert.equal(d.querySelectorAll('.notification-item').length, 2);
  assert.equal(d.querySelector('.notification-more').hidden, true);
  d.querySelector('.notification-item').click();
  await settle();
  assert.equal(d.querySelector('.notification-count').textContent, '1');
  assert.equal(d.querySelectorAll('.notification-item.unread').length, 1);
  d.querySelector('.notification-close').click();
  assert.equal(panel.open, false);
  assert.equal(opener.getAttribute('aria-expanded'), 'false');
  w.dispatchEvent(
    new w.CustomEvent('hlas:notification-summary', { detail: { latest: 2, unread: 0 } }),
  );
  assert.equal(d.querySelector('.notification-count').hidden, true);
  assert.equal(requests.filter(({ options }) => options.body).length, 1);
  dom.window.close();
  console.log('Notification center tests passed.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
