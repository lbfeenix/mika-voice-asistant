// The PC keeps its camera, reminder claims and remark scheduler. Only the paired room renders them.
(() => {
  const page = crypto.randomUUID();
  let room = null;
  let nextAudioUpdate = 0;
  let expires = 0;
  let running = false;
  let sample = null;
  let polling = false;
  let timer;
  let nextPoll = 0;
  const waiting = new Map();

  function settle(id, played) {
    const ticket = waiting.get(id);
    if (!ticket) return;
    waiting.delete(id);
    clearTimeout(ticket.timeout);
    ticket.resolve(played);
  }

  function active() {
    return !!room?.active && performance.now() < expires;
  }

  async function exchange(payload) {
    const response = await fetch('/api/quest/link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Local-Token': window.HlasSettings.csrf },
      body: JSON.stringify({ page, ...payload }),
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw Error('Could not synchronize the headset.');
    const next = await response.json();
    if (!Object.hasOwn(next, 'audio') && next.owner) next.audio = room?.audio;
    room = next;
    expires = performance.now() + 3500;
    for (const [id, played] of Object.entries(next.results)) settle(id, played);
    if (next.interaction && next.active && next.owner) {
      const definition = window.HlasReactions?.click(next.interaction);
      if (definition) void window.HlasQuest.reaction('interaction', definition);
    }
    return next;
  }

  async function poll() {
    if (polling) return;
    polling = true;
    clearTimeout(timer);
    try {
      const features = active() && room.source === 'pc' ? sample : null;
      const phoneFeatures = room?.phoneMusic && !features ? sample : null;
      sample = null;
      // Dance features can run at 15 Hz. Exchange SDP only on the slower audio heartbeat.
      const audio = performance.now() >= nextAudioUpdate ? window.HlasHeadset?.signal : undefined;
      const speech = window.HlasQuest.owner ? window.HlasAvatarSpeech?.() : null;
      const desktop = await exchange({ features, phoneFeatures, running, audio, speech });
      if (audio) {
        window.HlasHeadset.update(desktop.audio, page);
        nextAudioUpdate = performance.now() + 350;
      }
    } catch (error) {
      if (active() || room?.phoneMusic) console.warn('Avatar synchronization failed.', error);
    } finally {
      if (waiting.size && !active()) for (const id of waiting.keys()) settle(id, false);
      polling = false;
      const fast =
        (room?.phoneMusic && running) ||
        (active() && ((room.source === 'pc' && running) || window.HlasSpeech?.busy));
      const delay = fast ? 65 : active() ? 400 : 1000;
      nextPoll = performance.now() + delay;
      timer = setTimeout(poll, delay);
    }
  }

  function send(event) {
    if (!active() || !room.owner) return Promise.resolve(false);
    const id = crypto.randomUUID().replaceAll('-', '');
    const completed = new Promise((resolve) => {
      waiting.set(id, { resolve, timeout: setTimeout(() => settle(id, false), 125000) });
    });
    exchange({ room: room.id, enqueue: { ...event, id } })
      .then(({ accepted }) => {
        if (!accepted) settle(id, false);
      })
      .catch((error) => {
        console.error('Could not deliver the event to the headset.', error);
        settle(id, false);
      });
    return completed;
  }

  window.HlasQuest = {
    get active() {
      return active() && (room.audio?.direct === true || room.audio?.speakers !== false);
    },
    get owner() {
      return this.active && room.owner;
    },
    get available() {
      return (
        this.owner &&
        room.ready &&
        !room.quiet &&
        !room.music &&
        !waiting.size &&
        document.getElementById('toggleMikaSound')?.dataset.state !== 'muted'
      );
    },
    send,
    reaction(kind, definition, lines) {
      if (!definition?.enabled) return Promise.resolve(false);
      const volume = Number(document.getElementById('reactionVolume').value) / 100;
      const language = document.getElementById('communicationLanguage').value;
      const variants =
        lines ??
        (definition.text[language] ?? []).map(
          (line) => window.HlasMessageFormat?.format(line) ?? line,
        );
      return send({
        kind,
        definition: definition.id,
        lines: variants,
        volume,
        event: definition.event,
        silent:
          volume === 0 ||
          window.HlasSpeech?.enabled === false ||
          document.getElementById('toggleMikaSound')?.dataset.state === 'muted',
      });
    },
  };
  window.addEventListener('hlas:speech-state', () => {
    if (window.HlasQuest.owner) void poll();
  });
  document.getElementById('speechPlayer')?.addEventListener('timeupdate', () => {
    if (document.hidden && window.HlasQuest.owner && performance.now() >= nextPoll) void poll();
  });
  window.addEventListener('hlas:music-state', ({ detail }) => {
    running = !!detail.running;
    if (!running) sample = null;
    if (room?.phoneMusic) void poll();
  });
  window.addEventListener('hlas:music-features', ({ detail }) => {
    const headset = active() && room.source === 'pc';
    if (!running || (!room?.phoneMusic && !headset)) return;
    sample = detail.features;
    // Hidden tabs can throttle the regular heartbeat to one second or more.
    if (document.hidden && performance.now() >= nextPoll) void poll();
  });
  window.addEventListener('pagehide', () => {
    for (const id of waiting.keys()) settle(id, false);
    room = null;
  });
  poll();
})();
