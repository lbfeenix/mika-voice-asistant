(() => {
  'use strict';
  let enabled = false,
    csrf = '',
    current = null,
    polling = false;
  const seen = new Set();
  const panel = document.createElement('section');
  panel.style.cssText =
    'position:fixed;bottom:12px;left:12px;z-index:10000;background:#18212f;color:white;padding:12px;max-width:420px;border:2px solid #ffa938';
  const title = document.createElement('strong');
  title.textContent = 'Experimental ChatGPT bridge';
  const setup = document.createElement('p');
  setup.textContent =
    'Requires a Mika plugin connected in ChatGPT through an MCP tunnel. Open its panel and select Arm forwarding. Enabling this local bridge does not connect the plugin.';
  const toggle = document.createElement('button');
  toggle.textContent = 'Enable bridge';
  const input = document.createElement('textarea');
  input.placeholder = 'Test question for the open ChatGPT conversation';
  input.maxLength = 4000;
  const send = document.createElement('button');
  send.textContent = 'Send test question';
  const cancel = document.createElement('button');
  cancel.textContent = 'Cancel pending turn';
  const status = document.createElement('p');
  status.textContent = 'Disabled. Normal Mika conversation is active.';
  const question = document.createElement('p');
  const answer = document.createElement('p');
  const provenance = document.createElement('p');
  panel.append(title, setup, toggle, input, send, cancel, status, question, answer, provenance);
  document.body.append(panel);

  function renderTurn(turn) {
    if (!turn) return;
    const messages = {
      queued:
        'Waiting for the ChatGPT plugin panel to pick up this question. Check the MCP connection, open the panel, and select Arm forwarding. The question has not reached the ChatGPT conversation yet.',
      forwarding:
        'The plugin picked up the question. Waiting for ChatGPT to return an answer through mika_reply.',
      answered: 'Answer received from ChatGPT. Preparing local speech.',
      delivered: 'Reply delivered to local speech. Verify the voice and avatar manually.',
      cancelled: 'Test cancelled. A late reply will not be played.',
      expired:
        'No round trip completed within 180 seconds. Check the ChatGPT plugin connection and panel, then send a new question.',
    };
    status.textContent = turn.error || messages[turn.phase] || `Unknown test state: ${turn.phase}`;
    question.textContent = `Test question: ${turn.question || ''}`;
    answer.textContent = turn.answer
      ? `ChatGPT reply: ${turn.answer}`
      : 'ChatGPT reply: not received.';
    provenance.textContent = turn.answer_source
      ? `Source: ${turn.answer_source}. Turn ID: ${turn.id}. Standalone model submission is blocked while the bridge is enabled.`
      : `Turn ID: ${turn.id}. Waiting for an actual MCP speech tool call.`;
  }

  async function api(path, body) {
    if (!csrf) csrf = (await (await fetch('/api/app')).json()).csrf;
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Local-Token': csrf },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Bridge request failed.');
    return result;
  }

  async function submit(text) {
    try {
      if (!enabled) throw new Error('Enable the bridge first.');
      const result = await api('/probe/submit', { text });
      current = result.turn;
      renderTurn(current);
    } catch (error) {
      status.textContent = error.message;
    }
  }

  async function cancelTurn() {
    if (current && !['delivered', 'expired', 'cancelled'].includes(current.phase)) {
      await api('/probe/cancel', { id: current.id });
    }
  }

  toggle.onclick = async () => {
    try {
      if (enabled) await cancelTurn();
      await api('/probe/enable', { enabled: !enabled });
      enabled = !enabled;
      toggle.textContent = enabled ? 'Disable bridge' : 'Enable bridge';
      status.textContent = enabled
        ? 'Enabled. Questions go to the plugin panel, not the standalone model.'
        : 'Disabled. Normal Mika conversation is active.';
    } catch (error) {
      status.textContent = error.message;
    }
  };
  send.onclick = () => submit(input.value);
  cancel.onclick = () => cancelTurn().catch((error) => (status.textContent = error.message));

  // Capture before normal chat listeners, including automatic voice submission.
  window.addEventListener(
    'hlas:transcript',
    (event) => {
      if (!enabled) return;
      event.stopImmediatePropagation();
      const detail = typeof event.detail === 'string' ? { text: event.detail } : event.detail;
      input.value = detail?.text || '';
      if (document.getElementById('autoSendSTT')?.checked || detail?.forceSend) {
        submit(input.value);
      }
    },
    true,
  );
  document.addEventListener(
    'click',
    (event) => {
      if (!enabled || !event.target.closest?.('#sendQuestion')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      submit(document.getElementById('question').value);
    },
    true,
  );

  async function poll() {
    if (polling) return;
    polling = true;
    try {
      if (!enabled) return;
      const response = await fetch('/probe/state');
      if (!response.ok) throw new Error('Cannot read bridge state.');
      current = (await response.json()).turn;
      if (!current) return;
      renderTurn(current);
      if (current.phase !== 'answered' || seen.has(current.id)) return;
      seen.add(current.id);
      // Receipt is not proof of audible playback. The speech module owns playback.
      window.dispatchEvent(
        new CustomEvent('hlas:read-answer', { detail: { text: current.answer } }),
      );
      await api('/probe/delivered', { id: current.id });
      status.textContent = 'Reply delivered to local speech. Verify the voice and avatar manually.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      polling = false;
    }
  }
  const timer = setInterval(poll, 1000);
  window.addEventListener('pagehide', () => clearInterval(timer), { once: true });
})();
