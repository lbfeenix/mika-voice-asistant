export class QuestRoom {
  constructor(voice, visible, focused = visible) {
    this.voice = voice;
    this.motion = voice.motion;
    this.visible = visible;
    this.focused = focused;
    this.signal = voice.lifetime.signal;
    this.signal.addEventListener('abort', () => this.close(), { once: true });
  }

  start() {
    if (!this.signal.aborted) this.poll();
  }

  get ready() {
    return (
      this.visible() &&
      this.focused() &&
      !this.voice.recording &&
      !this.voice.desktopSpeech &&
      !this.voice.busy &&
      !this.voice.activity
    );
  }

  receiveMusic({ features, running }) {
    if (!this.visible()) return;
    const music = this.motion.music;
    if (features && features.time !== this.lastTime) {
      this.lastTime = features.time;
      music.configure(true);
      music.feed(features);
    } else if (!features && !running) {
      this.lastTime = null;
      music.configure(false);
    }
  }

  receive(update) {
    this.receiveMusic(update);
    this.voice.desktopSpeech =
      this.visible() && update.speech
        ? { ...update.speech, until: this.motion.clock + 0.35 }
        : null;
    const event = update.event;
    if (this.pending && this.voice.activity && this.pending !== event?.id) this.voice.interrupt();
    if (!event || !this.ready || this.pending || this.result) return;
    if (event.kind === 'interaction' && this.motion.gestures?.current?.touchFeedback)
      this.motion.gestures.clear();
    // Let a configured sequence finish, but allow automatic idle and dance clips to yield.
    if (this.motion?.occupied && !this.motion.automation.origin && !this.motion.music.clip) return;
    if (
      event.kind === 'remark' &&
      (this.motion.states.active?.disableRemarks || this.motion.music.dance.enabled)
    ) {
      this.result = { id: event.id, played: false };
      return;
    }
    this.pending = event.id;
    this.voice
      .playActivity(event, () => this.visible() && this.focused() && this.pending === event.id)
      .then((played) => {
        this.result = { id: event.id, played };
      })
      .catch((error) => {
        if (!this.signal.aborted && error.name !== 'AbortError')
          console.error('Headset reaction failed.', error);
        this.result = { id: event.id, played: false };
      })
      .finally(() => {
        this.pending = null;
      });
  }

  interact(part) {
    if (this.ready) this.interaction = part;
  }

  async poll() {
    const result = this.result;
    const visible = this.visible();
    try {
      const interaction = this.ready ? this.interaction : undefined;
      this.interaction = null;
      const body = JSON.stringify({
        interaction,
        source: 'pc',
        ready: this.ready,
        leave: !visible,
        quiet: !!this.motion.states.active?.disableRemarks,
        music: this.motion.music.dance.enabled,
        busy: !!this.pending || !this.ready,
        result,
      });
      if (!visible && !this.connected && !result) return;
      this.connected = visible;
      const update = await this.voice.connection.request('/room', body, 3000, this.signal);
      if (this.signal.aborted) return;
      if (result) this.result = null;
      this.receive(update);
    } catch (error) {
      if (this.signal.aborted) return;
      console.error('Room synchronization failed.', error);
    } finally {
      if (!this.signal.aborted)
        this.timer = setTimeout(() => this.poll(), this.visible() ? 65 : 350);
    }
  }

  close() {
    clearTimeout(this.timer);
    this.voice.connection
      .request(
        '/room',
        JSON.stringify({ leave: true, result: this.result }),
        2000,
        AbortSignal.timeout(2500),
      )
      .catch((error) => console.warn('Room will expire automatically.', error));
  }
}
