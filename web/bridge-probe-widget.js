(() => {
  'use strict';
  let sequence = 0,
    armed = false,
    busy = false,
    ready = false,
    hostOrigin = null;
  const requests = new Map();
  const status = document.getElementById('status');
  const arm = document.getElementById('arm');
  const send = document.getElementById('send');

  function call(method, params) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        requests.delete(id);
        reject(new Error(`Host timeout: ${method}`));
      }, 15000);
      requests.set(id, { resolve, reject, timer });
      window.parent.postMessage({ jsonrpc: '2.0', id, method, params }, hostOrigin || '*');
    });
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || (hostOrigin && event.origin !== hostOrigin)) return;
    const message = event.data;
    if (!message || message.jsonrpc !== '2.0') return;
    const pending = requests.get(message.id);
    if (!pending) return;
    if (!hostOrigin) hostOrigin = event.origin;
    clearTimeout(pending.timer);
    requests.delete(message.id);
    if (message.error) pending.reject(new Error(message.error.message));
    else pending.resolve(message.result);
  });

  async function tool(name, args = {}) {
    const result = await call('tools/call', { name, arguments: args });
    if (result.isError) throw new Error(result.content?.[0]?.text || 'Tool failed.');
    return result.structuredContent || JSON.parse(result.content[0].text);
  }

  async function forward() {
    if (!ready || busy) return;
    busy = true;
    try {
      const { turn } = await tool('mika_pending');
      if (!turn || turn.phase !== 'queued') {
        status.textContent = turn ? `Round trip: ${turn.phase}` : 'Waiting for a local question.';
        return;
      }
      await tool('mika_claim', { id: turn.id });
      const text =
        `Mika bridge probe, round-trip id ${turn.id}.\n` +
        `Answer the user's question below, then call mika_reply with this exact id and your answer. ` +
        `Do not claim that audible playback has completed.\n\nUser question:\n${turn.question}`;
      const result = await call('ui/message', {
        role: 'user',
        content: [{ type: 'text', text }],
      });
      if (result?.isError) throw new Error('Host rejected the conversation message.');
      status.textContent = `Message accepted by host: ${turn.id}. Waiting for mika_reply.`;
    } catch (error) {
      armed = false;
      arm.textContent = 'Arm forwarding';
      status.textContent = `${error.message} Cancel the local turn before retrying; no automatic resend.`;
    } finally {
      busy = false;
    }
  }

  arm.onclick = () => {
    armed = !armed;
    arm.textContent = armed ? 'Disarm forwarding' : 'Arm forwarding';
    if (armed) forward();
  };
  send.onclick = forward;
  call('ui/initialize', {
    protocolVersion: '2026-01-26',
    appInfo: { name: 'mika-bridge-probe', version: '0.1.0' },
    appCapabilities: {},
  })
    .then((host) => {
      window.parent.postMessage(
        { jsonrpc: '2.0', method: 'ui/notifications/initialized' },
        hostOrigin,
      );
      const capabilities = host.hostCapabilities || {};
      status.textContent = JSON.stringify({ host: host.hostInfo, capabilities }, null, 2);
      if (!capabilities.message || !capabilities.serverTools) {
        throw new Error('Host does not advertise message and serverTools capabilities.');
      }
      ready = true;
      arm.disabled = send.disabled = false;
    })
    .catch((error) => (status.textContent = error.message));
  const timer = setInterval(() => {
    if (armed) forward();
  }, 1500);
  window.addEventListener('pagehide', () => clearInterval(timer), { once: true });
})();
