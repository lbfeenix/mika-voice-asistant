import './expressions.js';
import { QuestDance } from './quest-dance.mjs';
import { AnimationAutomation } from './avatar-automation.mjs';
import { AvatarPerformance } from './avatar-performance.mjs';
import { animationItems } from './reaction-runner.mjs';
import { CompanionStates } from './state-runtime.mjs';
import { systemAnimations } from './avatar-system.mjs';
import { loadVRMA } from './avatar-vrma.mjs';

export class QuestMotion extends AvatarPerformance {
  constructor(vrm, bones) {
    super();
    this.system = new Map(systemAnimations().map((item) => [item.id, item]));
    this.queue = [];
    this.clock = 0;
    this.settings = { idle: true, emotions: true, events: {} };
    this.candidates = {};
    this.items = new Map();
    this.states = new CompanionStates({
      items: () => this.settings.states || [],
      changed: (state) => {
        if (state?.disableIdle) this.automation.activity();
      },
    });
    this.createStateAnimation({
      state: () => this.states.active,
      allowed: () =>
        !this.music.dance.enabled && !this.occupied && !this.voice?.recording && !this.voice?.busy,
      now: () => this.clock,
      find: (id) => this.items.get(id),
      load: async (item) => loadVRMA(await this.request(item.id)),
      onError: (error) => console.error('Could not play the current state.', error),
    });
    this.automation = new AnimationAutomation({
      state: () => ({
        ...this.settings,
        active: true,
        disableIdle: this.states.active?.disableIdle,
        dancing: this.music.dance.enabled,
        musicAnalyzing: this.music.dance.running,
        reaction: !!this.voice?.activity && this.voice.activity.kind !== 'remark',
        occupied: this.occupied,
        microphone: this.voice?.recording,
        speechBusy: this.voice?.busy,
        thinking: this.thinking,
        speaking: this.phase === 'speaking',
      }),
      items: (event) => this.candidates[event] || [],
      play: (item, { origin, valid }) => {
        const event = this.settings.events[origin];
        const ids = AnimationAutomation.selection(event, item);
        return this.playConfigured(ids, valid, event.id);
      },
      stop: () => this.clear(),
    });
    this.music = new QuestDance(this);
    this.bind(vrm, bones);
  }

  bind(vrm, bones) {
    if (this.vrm) {
      this.automation.suspend();
      this.clear();
    }
    super.bind(vrm, bones);
    this.music.bind(vrm, bones);
  }

  get occupied() {
    return !!this.gestures.current || this.imported.playing || this.queue.length > 0;
  }

  systemItem(id, rules) {
    const item = this.system.get(id);
    return item && { ...item, rules: { ...item.rules, ...rules } };
  }

  configure(settings, request) {
    this.request = request;
    if (JSON.stringify(this.settings) === JSON.stringify(settings)) return;
    this.automation.suspend();
    this.settings = settings;
    this.music.configure(this.music.dance.enabled, true);
    this.stateAnimation.reset();
    this.items = new Map(settings.motions.map((item) => [item.id, item]));
    for (const item of this.system.values()) {
      const configured = this.items.get(item.id);
      if (configured) this.items.set(item.id, this.systemItem(item.id, configured.rules));
    }
    this.states.refresh();
    const definitions = Object.entries(settings.events).map(([event, definition]) => ({
      ...definition,
      event,
      enabled: true,
    }));
    this.candidates = {};
    for (const { event } of definitions) {
      this.candidates[event] = animationItems(definitions, settings.motions, event);
    }
  }

  clear() {
    this.music.clip = false;
    this.emojiActive = false;
    this.gestures.clear();
    this.imported.clear();
    this.queue = [];
  }

  endSession() {
    this.automation.suspend();
    this.music.configure(false);
    this.states.set(null);
    this.stateAnimation.reset();
    this.clear();
    this.voice = null;
    this.resetSpeech();
    this.phase = null;
    this.request = null;
  }

  event(id) {
    this.states.event(id);
  }

  async playConfigured(ids, valid, eventId, dancing = false) {
    const motions = ids.map((id) => this.items.get(id)).filter(Boolean);
    if (!motions.length) return false;
    try {
      const start = await this.prepare(motions, (index) => this.request(motions[index].id), true);
      if (!valid()) return false;
      if (eventId) this.event(eventId);
      start(dancing);
      return true;
    } catch (error) {
      if (valid()) console.error('Could not play the configured animation.', error);
      return false;
    }
  }

  async prepare(motions, request, automatic = false) {
    const queue = await Promise.all(
      motions.map(async ({ id, rules }, index) => {
        const item = this.systemItem(id, rules);
        if (item) return item;
        const clip = await loadVRMA(await request(index));
        return { clip, rules };
      }),
    );
    return (dancing = false) => {
      if (!automatic) this.automation.cancel();
      this.clear();
      this.queue = queue;
      this.music.clip = dancing;
    };
  }

  updateActivity(voice) {
    const submitted = this.phase === 'recording' && voice?.busy;
    this.voice = voice;
    this.thinking = !!voice?.busy && !voice.responding;
    let phase = 'idle';
    if (voice?.recording) phase = 'recording';
    else if (this.thinking) phase = 'thinking';
    else if (voice?.responding || voice?.desktopSpeech) phase = 'speaking';
    if (phase !== this.phase) {
      if ((voice?.recording || voice?.busy) && this.music.clip) this.clear();
      this.automation.suspend();
      this.phase = phase;
    }
    if (!this.settings.enabled) return;
    if (submitted && !this.occupied)
      this.automation.trigger('question-input-completed', this.clock);
    this.automation.tick(this.clock);
  }

  update(dt, camera, voice) {
    this.clock += dt;
    if (voice?.desktopSpeech && this.clock >= voice.desktopSpeech.until) voice.desktopSpeech = null;
    this.updateActivity(voice);
    this.gestures.sample(this.clock);
    if (!this.gestures.current && !this.imported.playing && this.queue.length) {
      const { kind, clip, rules } = this.queue.shift();
      if (clip && this.music.clip) this.music.play(clip, rules);
      else if (clip) this.playClip(clip, this.clock, rules);
      else this.playGesture(kind, this.clock, rules);
    }
    this.stateAnimation.tick();
    const gesture = this.gestures.sample(this.clock);
    // Pause the wave on an open palm until the final lowering phase.
    if (gesture?.highFive) {
      const hold = Math.PI / 6;
      const lowering = Math.max(0, gesture.age - 2.1) / 0.5;
      gesture.age = Math.min(gesture.age, hold) + lowering * (2.6 - hold);
    }
    const music = this.music.sample(voice, gesture);
    const playback = voice?.playback;
    const desktop =
      !playback && !voice?.busy && !voice?.recording && !voice?.activity
        ? voice?.desktopSpeech
        : null;
    const elapsed = playback ? voice.context.currentTime - playback.start : 0;
    this.updateSpeech({
      speech: {
        playing: !!playback || !!desktop,
        mouth: desktop?.mouth,
        face: desktop?.face,
        clip: playback?.clip,
        cues: playback?.cues,
        time: elapsed,
        elapsed,
        duration: playback?.duration,
      },
      dt,
      gesture,
      emotions: this.settings.emotions,
      danceFace: music.face,
      lipSync: globalThis.AvatarLipSync,
      expressions: globalThis.AvatarExpressions,
      canPlay: () => !this.occupied && !this.automation.pending,
      play: (id) =>
        this.playConfigured([id], () => this.voice?.playback === playback && !this.occupied),
      stop: () => this.clear(),
    });
    this.updatePose({
      camera,
      dt,
      now: this.clock,
      gesture,
      music,
      musicClip: this.music.clip && this.imported.playing,
      musicLegs: this.music.legs,
      moving: this.settings.idle && !this.states.active?.disableIdle,
      thinking: this.thinking,
      lookAt: this.settings.lookAt ?? true,
      // Keep tracking the viewer while a completed gesture returns to rest.
      returnDuration: 0.17,
    });
  }
}
