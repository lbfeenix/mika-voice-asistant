// A single owner dispatches event speech, motion and delayed failure reactions.
export class ReactionRunner {
  constructor({
    items,
    language,
    speech,
    random = Math.random,
    now = Date.now,
    onState = () => {},
    onError = () => {},
    onEvent = () => {},
    format = (text) => text,
  }) {
    Object.assign(this, {
      items,
      language,
      speech,
      random,
      now,
      onState,
      onError,
      onEvent,
      format,
    });
    this.current = null;
    this.motionState = null;
    this.generation = 0;
    this.recent = new Map();
    this.lastText = new Map();
    this.lastAnimation = new Map();
  }
  get busy() {
    return !!this.current || !!this.motionState;
  }
  cancel() {
    this.generation++;
    const state = this.current || this.motionState;
    if (!state) return;
    this.current = null;
    this.motionState = null;
    state.resolve(false);
    state.motionResolve(false);
    this.onState(false);
    if (state.speech) this.speech()?.stopRemark();
    if (state.started) state.stop?.();
  }
  find(event) {
    return this.items().find((item) => item.event === event);
  }
  report(ticket, kind, error) {
    if (
      !ticket ||
      ticket.preview ||
      ticket.duringCapture ||
      ['error', 'rejection'].includes(ticket.event)
    ) {
      if (error) this.onError(error);
      return;
    }
    if (ticket.failure) return;
    ticket.failure = true;
    ticket.done.then((completed) => {
      if (!completed || ticket.generation !== this.generation || !ticket.valid()) return;
      if (error) this.onError(error);
      this.run(kind, { action: ticket.failureAction, stop: ticket.stop });
    });
  }
  request(event, options = {}) {
    const ticket = this.run(event, options);
    if (options.operation)
      Promise.resolve()
        .then(() => (ticket.valid() ? options.operation(ticket) : undefined))
        .then((result) => {
          if (result === false)
            this.report(ticket, 'rejection', new Error('The request was declined.'));
        })
        .catch((error) =>
          this.report(ticket, error.kind === 'rejection' ? 'rejection' : 'error', error),
        );
    return ticket;
  }
  run(
    event,
    {
      action = () => {},
      failureAction = action,
      valid = () => true,
      silent = false,
      stop,
      preview = false,
      definition,
      requireSpeech = false,
      literalText = false,
      duringCapture = false,
      localSpeech = false,
    } = {},
  ) {
    this.cancel();
    const selected = definition || this.find(event),
      item = selected?.enabled ? selected : null;
    if (!preview && item && valid()) this.onEvent(item.id);
    let resolve, motionResolve;
    const spoken = new Promise((complete) => {
        resolve = complete;
      }),
      motionDone = new Promise((complete) => {
        motionResolve = complete;
      });
    const done = Promise.all([spoken, motionDone]).then((results) => results.every(Boolean));
    const generation = this.generation;
    const actionValid = () => generation === this.generation && valid();
    const ticket = {
      generation,
      event,
      done,
      spoken,
      valid: actionValid,
      preview,
      failureAction,
      stop,
      failure: false,
      duringCapture,
    };
    const state = { event, started: false, speech: false, stop, resolve, motionResolve };
    this.current = state;
    const alive = () => this.current === state && actionValid();
    const finish = (completed = true) => {
      state.speech = false;
      resolve(completed);
      if (!completed) motionResolve(false);
      if (this.current === state) {
        this.current = null;
        this.onState(this.busy);
      }
    };
    let animations = item?.animations;
    if (animations && item.selection === 'random' && animations.length) {
      const alternatives = animations.filter((id) => id !== this.lastAnimation.get(item.id));
      const pool = alternatives.length ? alternatives : animations;
      animations = [pool[Math.min(pool.length - 1, Math.floor(this.random() * pool.length))]];
    }
    const motion = animations ?? [];
    const start = () => {
      if (state.started || !alive()) return;
      state.started = true;
      this.motionState = state;
      this.onState(true);
      const motionFinished = (completed) => {
        motionResolve(completed);
        if (this.motionState === state) {
          this.motionState = null;
          this.onState(this.busy);
        }
      };
      if (!preview && Array.isArray(motion) && motion.length)
        this.lastAnimation.set(item.id, motion.at(-1));
      try {
        Promise.resolve(action(motion, actionValid))
          .then((ok) => {
            motionFinished(true);
            if (ok === false && actionValid())
              this.report(
                ticket,
                'rejection',
                new Error('The animation cannot be played right now.'),
              );
          })
          .catch((error) => {
            motionFinished(true);
            if (actionValid())
              this.report(ticket, error.kind === 'rejection' ? 'rejection' : 'error', error);
          });
      } catch (error) {
        motionFinished(true);
        this.report(ticket, error.kind === 'rejection' ? 'rejection' : 'error', error);
      }
    };
    let variants;
    try {
      variants = (item?.text?.[this.language()] || [])
        .map((text) => (literalText ? text : this.format(text)))
        .filter((text) => text.trim());
    } catch (error) {
      finish(false);
      this.onError(error);
      return ticket;
    }
    const available = variants.filter((text) => text !== this.lastText.get(item?.id));
    const pool = available.length ? available : variants;
    const text = pool[Math.min(pool.length - 1, Math.floor(this.random() * pool.length))];
    const cooling =
      item &&
      !preview &&
      this.now() - (this.recent.get(item.id) ?? -Infinity) < item.cooldown * 1000;
    const hasSound = !!item?.vocalReaction;
    if (
      !item ||
      silent ||
      this.speech()?.enabled === false ||
      (!text && !hasSound) ||
      cooling ||
      !valid()
    ) {
      start();
      finish(!requireSpeech && valid());
      return ticket;
    }
    if (hasSound) {
      this.onState(true);
      state.speech = true;
      let textPlayed = false,
        failure = null;
      const cancelled = (error) => {
        if (!error?.cancelled) return false;
        this.generation++;
        if (state.started) state.stop?.();
        if (this.motionState === state) this.motionState = null;
        finish(false);
        return true;
      };
      const started = (isText) => {
        if (!alive()) return;
        if (isText) textPlayed = true;
        if (!preview) {
          this.recent.set(item.id, this.now());
          if (isText) this.lastText.set(item.id, text);
        }
        if (item.timing === 'together') start();
      };
      const complete = (error) => {
        if (!alive()) {
          if (this.current === state) finish(false);
          return;
        }
        if (cancelled(error)) return;
        start();
        finish(!requireSpeech || (textPlayed && !error));
        if (error?.unavailable) return;
        if (error || failure) this.report(ticket, 'error', error || failure);
      };
      const speakText = () => {
        if (!alive()) return;
        if (!text) {
          complete();
          return;
        }
        const accepted = this.speech()?.previewRemark({
          text,
          cacheAudio: true,
          ...(localSpeech ? { localSpeech } : {}),
          reaction: true,
          duringCapture,
          failOnBlocked: requireSpeech,
          canPlay: alive,
          onPlay: () => started(true),
          onEnd: complete,
        });
        if (!accepted) complete();
      };
      const accepted = this.speech()?.previewVocalReactionKind?.({
        kind: item.vocalReaction,
        duringCapture,
        canPlay: alive,
        onPlay: () => started(false),
        onEnd: (error) => {
          if (!alive()) {
            if (this.current === state) finish(false);
            return;
          }
          if (cancelled(error)) return;
          if (error && !error.unavailable) failure = error;
          // Speech releases its session after onEnd returns. Start the text
          // on the next microtask so the two audio parts cannot overlap.
          Promise.resolve().then(speakText);
        },
      });
      if (!accepted) speakText();
      return ticket;
    }
    this.onState(true);
    let played = false;
    state.speech = true;
    const accepted = this.speech()?.previewRemark({
      text,
      cacheAudio: true,
      ...(localSpeech ? { localSpeech } : {}),
      reaction: true,
      duringCapture,
      failOnBlocked: requireSpeech,
      canPlay: alive,
      onPlay: () => {
        if (!alive() || played) return;
        played = true;
        if (!preview) {
          this.recent.set(item.id, this.now());
          this.lastText.set(item.id, text);
        }
        if (item.timing === 'together') start();
      },
      onEnd: (error) => {
        if (!alive()) {
          if (this.current === state) finish(false);
          return;
        }
        if (error?.cancelled) {
          this.generation++;
          if (state.started) state.stop?.();
          if (this.motionState === state) this.motionState = null;
          finish(false);
          return;
        }
        start();
        finish(!requireSpeech || (played && !error));
        if (error && !error.unavailable) this.report(ticket, 'error', error);
      },
    });
    if (!accepted) {
      state.speech = false;
      start();
      finish(!requireSpeech);
    }
    return ticket;
  }
}

// Project event assignments onto the shared system and imported animation catalog.
export function animationItems(library, items, event) {
  const definitions = library.filter(
    (item) => item.enabled && (event ? item.event === event : true),
  );
  return items.map((item) => {
    const assigned = definitions.filter((definition) => definition.animations.includes(item.id));
    const definition = assigned.find((definition) => definition.event === event);
    return {
      ...item,
      rules: {
        ...item.rules,
        commands: [],
        commandsByLanguage: { cs: [], en: [] },
        clickEnabled: false,
        clickParts: [],
        events: assigned.map((definition) => definition.event),
        idleEnabled: assigned.some((definition) => definition.event === 'idle'),
        danceEnabled: assigned.some((definition) => definition.event === 'music-dance'),
        cooldown: definition?.cooldown ?? 0,
      },
    };
  });
}
