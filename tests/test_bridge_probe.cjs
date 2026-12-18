const { readTemplates } = require('./page-fixture.cjs');
// These are simulated host tests, not evidence of a live ChatGPT connection.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const tick = () => new Promise((resolve) => setImmediate(resolve));

async function localTest() {
  const dom = new JSDOM(
    '<body><button id="sendQuestion">Send</button><textarea id="question"></textarea><input id="autoSendSTT" type="checkbox" checked></body>',
    { url: 'http://127.0.0.1:8877/', runScripts: 'outside-only' },
  );
  const w = dom.window;
  let poll;
  let turn = null;
  let standalone = 0;
  let speech = 0;
  const submissions = [];
  w.setInterval = (callback) => {
    poll = callback;
    return 1;
  };
  w.fetch = async (path, options) => {
    const body = options ? JSON.parse(options.body) : null;
    if (path === '/probe/submit') {
      submissions.push(body.text);
      turn = { id: 'turn-1', phase: 'queued', question: body.text };
    }
    if (path === '/probe/delivered') turn.phase = 'delivered';
    if (path === '/probe/cancel') turn.phase = 'cancelled';
    return { ok: true, json: async () => (path === '/api/app' ? { csrf: 'test' } : { turn }) };
  };
  w.document.body.insertAdjacentHTML('beforeend', readTemplates('bridgeProbeTemplate'));
  w.eval(fs.readFileSync('web/bridge-probe-local.js', 'utf8'));
  w.addEventListener('hlas:transcript', () => standalone++);
  w.addEventListener('hlas:read-answer', () => speech++);
  w.dispatchEvent(new w.CustomEvent('hlas:transcript', { detail: { text: 'Normal' } }));
  assert.equal(standalone, 1);
  const toggle = [...w.document.querySelectorAll('button')].find(
    (b) => b.textContent === 'Enable bridge',
  );
  toggle.click();
  await tick();
  w.dispatchEvent(new w.CustomEvent('hlas:transcript', { detail: { text: 'From microphone' } }));
  await tick();
  assert.equal(standalone, 1);
  assert.deepEqual(submissions, ['From microphone']);
  assert.match(
    w.document.body.textContent,
    /question has not reached the ChatGPT conversation yet/,
  );
  assert.match(w.document.body.textContent, /Test question: From microphone/);
  assert.match(w.document.body.textContent, /ChatGPT reply: not received/);
  turn = { id: 'turn-1', phase: 'answered', answer: 'The answer', answer_source: 'mcp:mika_reply' };
  await poll();
  await poll();
  assert.equal(speech, 1);
  assert.match(w.document.body.textContent, /Source: mcp:mika_reply/);
  toggle.click();
  await tick();
  w.dispatchEvent(new w.CustomEvent('hlas:transcript', { detail: { text: 'Normal again' } }));
  assert.equal(standalone, 2);
  dom.window.close();
}

async function widgetTest() {
  const dom = new JSDOM(fs.readFileSync('web/bridge-probe-widget.html', 'utf8'), {
    url: 'https://widget.example/',
    runScripts: 'outside-only',
  });
  const w = dom.window;
  let poll;
  let phase = 'queued';
  let messages = 0;
  w.setInterval = (callback) => {
    poll = callback;
    return 1;
  };
  w.postMessage = (packet) => {
    if (!('id' in packet)) return;
    let result;
    if (packet.method === 'ui/initialize') {
      result = {
        hostInfo: { name: 'SIMULATED HOST' },
        hostCapabilities: { message: {}, serverTools: {} },
      };
    } else if (packet.method === 'tools/call') {
      if (packet.params.name === 'mika_claim') phase = 'forwarding';
      result = {
        structuredContent: { turn: { id: 'turn-1', question: 'What is 6 times 7?', phase } },
      };
    } else if (packet.method === 'ui/message') {
      messages++;
      assert.match(packet.params.content[0].text, /turn-1/);
      assert.match(packet.params.content[0].text, /mika_reply/);
      result = {};
    }
    queueMicrotask(() => {
      w.dispatchEvent(
        new w.MessageEvent('message', {
          source: w,
          origin: 'https://host.example',
          data: { jsonrpc: '2.0', id: packet.id, result },
        }),
      );
    });
  };
  w.eval(fs.readFileSync('web/bridge-probe-widget.js', 'utf8'));
  await tick();
  assert.equal(w.document.getElementById('arm').disabled, false);
  await poll();
  assert.equal(messages, 0, 'Forwarding requires explicit arming');
  w.document.getElementById('arm').click();
  await tick();
  await poll();
  await tick();
  assert.equal(messages, 1, 'A claimed question must not be forwarded twice');
  dom.window.close();
}

(async () => {
  await localTest();
  await widgetTest();
  console.log('OK: bridge local routing and simulated MCP Apps host round trip.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
