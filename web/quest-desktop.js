(() => {
  const element = (id) => document.getElementById(id);
  const translate = (text) => window.HlasI18n.t(text);
  const panel = element('vrPanel');
  const label = element('vrStatus');
  const audioStats = element('vrAudioStats');
  let session;
  let microphone;
  const borrowed = new Set();
  let expires = 0;
  let lastError = '';
  let actionPending = false;

  async function post(path, body, signal) {
    const response = await fetch('/api/quest/' + path, {
      method: 'POST',
      headers: {
        'X-Local-Token': window.HlasSettings.csrf,
        'Content-Type': 'application/json',
      },
      body,
      signal,
    });
    if (!response.ok) throw Error(translate((await response.json()).error));
    return response;
  }

  async function settings(action = 'status') {
    if (actionPending) return;
    actionPending = true;
    try {
      const response = await post(
        'settings',
        JSON.stringify({ action, address: element('vrAddress').value }),
        AbortSignal.timeout(45000),
      );
      const state = await response.json();
      element('vrNetwork').hidden = !!state.url;
      element('vrDetails').hidden = !state.url;
      element('vrForget').hidden = !state.url && !state.saved;
      element('vrPairing').hidden = !!state.paired;
      element('vrUrl').textContent = state.url || '';
      element('vrCode').textContent = state.locked ? '' : state.code || '';
      element('vrFingerprint').textContent = state.fingerprint || '';
      if (!state.url) {
        const select = element('vrAddress');
        const selected = select.value;
        if (Array.from(select.options, (option) => option.value).join() !== state.addresses.join())
          select.replaceChildren(...state.addresses.map((ip) => new Option(ip, ip)));
        if (state.addresses.includes(selected)) select.value = selected;
        element('vrEnable').disabled = !select.value;
      }
      let message = 'Open the address in the headset and enter the pairing code.';
      if (!state.url)
        message = state.addresses.length
          ? 'Headset connection disabled.'
          : 'No private IPv4 address found. Check Wi-Fi.';
      else if (state.locked)
        message = 'Pairing locked. Disable the connection and enable pairing again.';
      else if (state.connected) message = 'Headset audio connected.';
      else if (state.online) message = 'Headset connected.';
      else if (state.paired) message = 'Paired. Waiting for the headset.';
      label.textContent = state.error ? translate(state.error) : lastError || translate(message);
    } catch (error) {
      label.textContent = error.message;
    } finally {
      actionPending = false;
    }
  }

  element('vrEnable').onclick = () => settings('enable');
  element('vrForget').onclick = () => settings('forget');
  panel.addEventListener('toggle', () => {
    if (panel.open) void settings();
  });

  function selectMicrophone(track) {
    if (track === microphone) return;
    for (const clone of borrowed) clone.stop();
    borrowed.clear();
    microphone = track;
    window.dispatchEvent(new CustomEvent('hlas:headset-microphone'));
  }

  function disconnect() {
    if (!session) return;
    session.abort.abort();
    session.peer.close();
    session.context?.close();
    session = null;
    audioStats.hidden = true;
    selectMicrophone(null);
  }

  async function prepareOutput(current, signal, { rate, channels, id }) {
    signal.throwIfAborted();
    const context = new AudioContext({ latencyHint: 'playback' });
    current.context = context;
    await context.audioWorklet.addModule('/quest-output.js');
    signal.throwIfAborted();
    const node = new AudioWorkletNode(context, 'quest-output', {
      outputChannelCount: [2],
      processorOptions: { channels, sourceRate: rate },
    });
    const output = context.createMediaStreamDestination();
    node.connect(output);
    // Let the default Windows device pace Firefox's graph even when only WebRTC is audible.
    // Never return the captured mix to loopback at an audible level.
    const mute = context.createGain();
    mute.gain.value = 0;
    node.connect(mute);
    mute.connect(context.destination);
    await current.peer.getSenders()[0].replaceTrack(output.stream.getAudioTracks()[0]);
    await context.resume();
    signal.throwIfAborted();
    current.windowsOutput = { node, id };
    lastError = '';
    return node.port;
  }

  function showPlayback(stats, direct = false) {
    audioStats.hidden = !stats;
    if (!stats) return;
    const { interruptions, overflows, gap, reserve, incoming } = stats;
    const details = translate(
      'Audio interruptions: {count} (overflows: {overflows}) · Longest gap: {gap} ms · Buffer: {reserve} ms · Input per second of playback: {incoming} ms',
    )
      .replace('{count}', interruptions)
      .replace('{overflows}', overflows)
      .replace('{gap}', gap)
      .replace('{reserve}', reserve)
      .replace('{incoming}', incoming);
    audioStats.textContent = (direct ? 'PCM · ' : 'WebRTC · ') + details;
  }

  async function sendOutput(current, page) {
    const signal = AbortSignal.any([current.abort.signal, current.capture.signal]);
    const worker = new Worker('/quest-stream.js');
    return new Promise((resolve, reject) => {
      signal.addEventListener(
        'abort',
        () => {
          worker.terminate();
          resolve();
        },
        { once: true },
      );
      worker.onerror = (event) => reject(Error(event.message));
      worker.onmessage = ({ data }) => {
        if (signal.aborted) return;
        if (data.playback) return showPlayback(data.playback);
        if (Object.hasOwn(data, 'error')) return reject(Error(data.error));
        prepareOutput(current, signal, data)
          .then((port) => worker.postMessage(port, [port]))
          .catch(reject);
      };
      worker.postMessage({ page, token: window.HlasSettings.csrf });
    });
  }

  async function answer(current, offer) {
    const peer = current.peer;
    await peer.setRemoteDescription({ type: 'offer', sdp: offer.sdp });
    const transceiver = peer.getTransceivers()[0];
    if (peer.getTransceivers().length !== 1 || transceiver?.receiver.track.kind !== 'audio')
      throw Error('Invalid headset audio offer.');
    transceiver.direction = current.speakers
      ? current.microphone
        ? 'sendrecv'
        : 'sendonly'
      : 'recvonly';
    await peer.setLocalDescription(await peer.createAnswer());
    await window.HlasGatherIce(peer);
    if (session === current) current.answer = { id: offer.id, sdp: peer.localDescription.sdp };
  }

  function update(data, page) {
    expires = performance.now() + 5000;
    if (!data?.offer || (!data.microphone && !data.speakers)) {
      disconnect();
      showPlayback(data?.playback, true);
      lastError = '';
      return;
    }
    if (
      session?.id !== data.offer.id ||
      session.speakers !== data.speakers ||
      session.microphone !== data.microphone
    ) {
      disconnect();
      const peer = new RTCPeerConnection({ iceServers: [] });
      const current = {
        peer,
        id: data.offer.id,
        started: performance.now(),
        abort: new AbortController(),
        speakers: data.speakers,
        microphone: data.microphone,
      };
      session = current;
      peer.ontrack = ({ track }) => {
        track.onunmute = () => {
          if (session === current && current.microphone && peer.connectionState === 'connected')
            selectMicrophone(track);
        };
        track.onended = () => {
          if (microphone === track) selectMicrophone(null);
        };
      };
      peer.onconnectionstatechange = () => {
        if (session !== current) return;
        if (peer.connectionState !== 'connected') selectMicrophone(null);
        if (peer.connectionState === 'failed') disconnect();
      };
      answer(current, data.offer).catch((error) => {
        if (session !== current) return;
        console.error('Headset negotiation failed.', error);
        lastError = translate('Could not establish headset audio.');
        disconnect();
      });
      return;
    }
    if (!data.speakers) showPlayback(data.playback, true);
    if (session.peer.connectionState !== 'connected' || !data.connected) {
      if (performance.now() - session.started > 18000) {
        lastError = translate('Could not establish headset audio.');
        disconnect();
      }
      return;
    }
    session.started = performance.now();
    if (!session.streaming && !session.retry) lastError = '';
    const track = session.peer.getReceivers()[0]?.track;
    if (session.microphone && track && !track.muted && track.readyState === 'live')
      selectMicrophone(track);
    if (session.speakers && !session.streaming && performance.now() >= (session.retry || 0)) {
      const current = session;
      current.streaming = true;
      current.capture = new AbortController();
      sendOutput(current, page).catch((error) => {
        if (session !== current) return;
        current.capture.abort();
        console.error('PC audio capture failed.', error);
        lastError = translate('Could not capture Windows audio. Check the default output.');
        current.windowsOutput = null;
        audioStats.hidden = true;
        current.context?.close();
        current.streaming = false;
        current.retry = performance.now() + 5000;
      });
    }
  }

  window.HlasHeadset = {
    update,
    get signal() {
      return { answer: session?.answer };
    },
    get windowsOutput() {
      return session?.windowsOutput;
    },
    get microphone() {
      return microphone?.readyState === 'live' ? microphone : null;
    },
    getUserMedia(constraints) {
      if (this.microphone) {
        const clone = microphone.clone();
        borrowed.add(clone);
        return Promise.resolve(new MediaStream([clone]));
      }
      return navigator.mediaDevices.getUserMedia(constraints);
    },
  };
  setInterval(() => {
    if (performance.now() > expires) disconnect();
    for (const clone of borrowed) if (clone.readyState === 'ended') borrowed.delete(clone);
    if (panel.open) void settings();
  }, 2000);
  window.addEventListener('pagehide', disconnect);
})();
