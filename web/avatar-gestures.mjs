export const animationDurationLabel = (seconds) =>
  Number(seconds).toLocaleString(globalThis.window?.HlasI18n?.locale || 'cs-CZ', {
    maximumFractionDigits: 2,
  }) + ' s';
export const gestureDuration = (kind) =>
  ({
    nod: 1.2,
    shake: 1.6,
    think: 3.2,
    explain: 4.4,
    explainLeft: 4.4,
    shrug: 3.4,
    explainBoth: 4.4,
    bow: 3.6,
    welcome: 3.2,
    amused: 3,
    curious: 3.8,
  })[kind] || 2.6;
export function gestureWeight(age, duration, transition = 0.5) {
  const ramp = Math.max(0, Math.min(1, age / transition, (duration - age) / transition));
  return ramp * ramp * (3 - 2 * ramp);
}

export class AvatarGestures {
  constructor() {
    this.current = null;
    this.queue = [];
    this.thinkDirection = -1;
    this.curiousDirection = -1;
  }
  clear() {
    this.current = null;
    this.queue = [];
  }
  request(kind, now, repeatCount = 1, heightOffsetCm = 0) {
    this.sample(now);
    if (
      [
        'nod',
        'shake',
        'think',
        'explain',
        'explainLeft',
        'shrug',
        'explainBoth',
        'bow',
        'welcome',
        'amused',
        'curious',
      ].includes(kind)
    ) {
      if (this.current) return; // Automatic gestures must not replace a listening cue.
      this.current = { kind, start: now, remaining: repeatCount, heightOffsetCm };
      if (kind === 'think') this.current.direction = this.thinkDirection *= -1;
      if (kind === 'curious') this.current.direction = this.curiousDirection *= -1;
      if (['welcome', 'amused'].includes(kind)) this.current.face = 'smile';
      return;
    }
    const next = {
      remaining: repeatCount,
      heightOffsetCm,
      kind: 'wave',
      side:
        kind === 'waveBoth'
          ? 'both'
          : kind === 'question-end' || kind === 'stop'
            ? 'left'
            : 'right',
      face:
        kind === 'wake' || kind === 'waveBoth'
          ? 'smile'
          : kind === 'question-end' || kind === 'stop'
            ? 'neutral'
            : null,
      start: now,
    };
    if (kind === 'question-end' && this.current?.face === 'smile') {
      // Wake phrase and question can be confirmed in the same Whisper result.
      // Show both acknowledgements instead of replacing the greeting immediately.
      this.queue = [next];
      return;
    }
    this.current = next;
    this.queue = [];
  }
  sample(now) {
    while (this.current) {
      const duration = gestureDuration(this.current.kind);
      if (now - this.current.start < duration) break;
      const end = this.current.start + duration;
      if ((this.current.remaining ?? 1) > 1) {
        this.current.remaining--;
        this.current.start = end;
        continue;
      }
      this.current = this.queue.shift() || null;
      if (this.current) this.current.start = end;
    }
    if (!this.current) return null;
    const age = Math.max(0, now - this.current.start);
    return {
      ...this.current,
      age,
      weight: gestureWeight(
        age,
        gestureDuration(this.current.kind),
        [
          'think',
          'shrug',
          'explainBoth',
          'explain',
          'explainLeft',
          'bow',
          'welcome',
          'curious',
        ].includes(this.current.kind)
          ? 1
          : 0.5,
      ),
    };
  }
}

// Uses elapsed wall time, so a hidden tab never catches up with a burst of gestures.
export class AutomaticGestures {
  constructor() {
    this.reset();
  }
  reset() {
    this.state = 'idle';
    this.next = 0;
  }
  update(now, { enabled, thinking, playing, busy }, gestures) {
    const state = !enabled ? 'idle' : playing ? 'speaking' : thinking ? 'thinking' : 'idle';
    if (state !== this.state) {
      this.state = state;
      this.next = now + (state === 'thinking' ? 0.7 : 1.4);
    }
    if (state === 'idle' || busy || now < this.next) return;
    if (gestures.sample(now)) {
      this.next = now + 1;
      return;
    }
    gestures.request(state === 'thinking' ? 'think' : 'explain', now);
    this.next = now + (state === 'thinking' ? 9 : 8);
  }
}
