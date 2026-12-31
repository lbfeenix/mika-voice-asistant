import { MusicDance } from './avatar-music.mjs';
import { MusicLegs } from './avatar-music-legs.mjs';
import { MusicAnimations } from './music-animations.mjs';

export class QuestDance {
  constructor(motion) {
    this.motion = motion;
    this.dance = new MusicDance();
    this.legs = new MusicLegs();
    this.scheduler = new MusicAnimations({
      items: () => motion.candidates['music-dance'] || [],
      lastPlayed: motion.automation.lastPlayed,
      state: () => {
        const { clock, settings, imported, gestures, voice } = motion;
        return {
          enabled: this.dance.enabled && !!settings.events['music-dance'],
          ...MusicAnimations.tempoState(this.dance, clock),
          blocked:
            this.blocked || !!gestures.current || (imported.playing && !this.clip) || !!voice?.busy,
          playing: this.clip && imported.playing,
          tolerance: settings.dance?.tolerance,
          min: settings.min,
          max: settings.max,
        };
      },
      play: async (item, { valid }) => {
        const event = motion.settings.events['music-dance'];
        const ids = this.scheduler.selection(event, item);
        return motion.playConfigured(ids, valid, event.id, true);
      },
      stop: () => {
        if (this.clip) {
          this.motion.queue = [];
          this.motion.imported.stop(
            this.motion.clock,
            this.blocked ? 0.12 : this.dance.timing.release,
          );
        }
      },
    });
  }

  bind(vrm, bones) {
    this.baseHeading = vrm.scene?.rotation.y || 0;
    this.legs.bind(bones, vrm.meta?.metaVersion === '0' ? -1 : 1);
    this.dance.pause();
    this.scheduler.cancel();
    this.clip = false;
  }

  configure(running, force = false) {
    if (!force && this.dance.enabled === running) return;
    if (running) this.motion.automation.suspend();
    else this.scheduler.cancel();
    this.dance.configure({ ...this.motion.settings.dance, running, dance: running });
  }

  feed(features) {
    this.lastPacket = this.motion.clock;
    this.dance.receive(features, this.motion.clock);
  }

  play(clip, rules) {
    const { clock } = this.motion;
    const { start, rate } = MusicAnimations.playback(this.dance, { rules }, clock);
    this.motion.playClip(clip, start, rules, rate);
    this.clip = true;
  }

  sample(voice, gesture) {
    const { clock, imported } = this.motion;
    // A tab switch can delay PC samples. Coast without replaying onsets or inventing a beat.
    const age = clock - this.lastPacket;
    if (this.dance.enabled && age > 1.5) this.configure(false);
    else if (this.dance.features && clock - this.dance.received > 0.2) {
      this.dance.receive(
        {
          ...this.dance.features,
          phase: null,
          onset: false,
          bassOnset: false,
          midOnset: false,
          onsetStrength: 0,
        },
        clock,
      );
    }
    this.blocked = !!(
      voice?.recording ||
      voice?.busy ||
      voice?.activity ||
      gesture ||
      (imported.playing && !this.clip)
    );
    if (this.clip && !imported.playing && !this.motion.queue.length) this.clip = false;
    this.scheduler.tick(clock);
    const music = this.dance.sample(clock, { blocked: this.blocked });
    if (this.motion.vrm.scene && (this.dance.enabled || music.weight > 0 || this.rotating)) {
      this.rotating = !!music.heading;
      this.motion.vrm.scene.rotation.y = this.baseHeading + music.heading;
      this.motion.vrm.scene.updateWorldMatrix(true, true);
    }
    return music;
  }
}

// Polls can return the same sample repeatedly. Only a new analysis time renews the lease.
export function receiveMusic(music, { features, running }) {
  if (!features) {
    if (!running) {
      music.lastTime = null;
      music.configure(false);
    }
    return;
  }
  if (
    features.time === music.lastTime ||
    !Number.isFinite(features.energy) ||
    !Number.isFinite(features.time)
  )
    return;
  music.lastTime = features.time;
  music.configure(true);
  music.feed(features);
}
