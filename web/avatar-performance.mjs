import { systemGestureIntensity } from './avatar-system.mjs';
import { AvatarGaze } from './avatar-gaze.mjs';
import { AvatarGestures } from './avatar-gestures.mjs';
import { applyArmPose, applyGesturePose, AvatarPoseFrame } from './avatar-pose.mjs';
import { StateAnimation } from './state-runtime.mjs';
import { VRMAPlayback, exportGestureVRMA, loadVRMA } from './avatar-vrma.mjs';
import { StateMotion } from './avatar-state-motion.mjs';
import { applyMusicPose } from './avatar-music.mjs';

function applyIdlePose(bones, time, moving, thinking, gesture, musicWeight = 0) {
  const scale = (gesture?.kind === 'bow' ? 1 - 0.5 * gesture.weight : 1) * (1 - musicWeight);
  const sway = moving ? Math.sin(time * 0.85) : 0;
  bones.spine?.rotation.set(0, 0, sway * 0.03 * scale);
  bones.chest?.rotation.set(moving ? Math.sin(time * 1.8) * 0.018 * scale : 0, 0, 0);
  bones.neck?.rotation.set(0, 0, 0);
  bones.head?.rotation.set(
    moving ? ((thinking ? 0.055 : 0) + Math.sin(time * 0.7) * 0.045) * scale : 0,
    moving ? Math.sin(time * 0.45) * 0.075 * scale : 0,
    sway * 0.035 * scale,
  );
  bones.leftShoulder?.rotation.set(0, 0, 0);
  bones.rightShoulder?.rotation.set(0, 0, 0);
}

class AvatarFace {
  constructor() {
    this.mouth = 0;
    this.time = 0;
    this.nextBlink = 2;
    this.blinkStart = -10;
  }

  update(vrm, dt, playing, target, face, gesture, danceFace = null) {
    const expression = (name, value) => vrm.expressionManager?.setValue(name, value);
    this.mouth = playing ? this.mouth + (target - this.mouth) * (1 - Math.exp(-dt * 24)) : 0;
    expression('aa', this.mouth * 0.85);
    expression('oh', this.mouth * 0.12);
    for (const name of ['happy', 'sad', 'angry', 'surprised', 'relaxed'])
      expression(name, face?.emotion === name ? face.weight * 0.65 : name === 'relaxed' ? 0.12 : 0);
    expression('blinkRight', face?.emotion === 'wink' ? face.weight * 0.9 : 0);
    if (face?.emotion === 'wink') expression('happy', face.weight * 0.4);
    if (gesture?.face) {
      for (const name of ['happy', 'sad', 'angry', 'surprised', 'relaxed'])
        expression(name, name === 'happy' && gesture.face === 'smile' ? gesture.weight * 0.65 : 0);
      expression('blinkRight', 0);
    }
    if (danceFace) expression('happy', danceFace.smile);
    this.time += dt;
    if (this.time >= this.nextBlink) {
      this.blinkStart = this.time;
      this.nextBlink = this.time + 2.7 + Math.random() * 3;
    }
    const b = (this.time - this.blinkStart) / 0.17;
    const blink = b >= 0 && b < 1 ? Math.sin(Math.PI * b) : 0;
    expression('blink', Math.max(blink, danceFace?.eyes || 0));
  }
}

// Both renderers feed one normalized rig. Only input clocks, cameras and scene effects differ.
export class AvatarPerformance {
  constructor(onClipEnd) {
    this.frame = new AvatarPoseFrame();
    this.gestures = new AvatarGestures();
    this.imported = new VRMAPlayback(onClipEnd);
    this.stateMotion = new StateMotion();
    this.gaze = new AvatarGaze();
    this.face = new AvatarFace();
    this.resetSpeech();
    this.time = 0;
  }

  bind(vrm, bones) {
    this.vrm = vrm;
    this.bones = bones;
    this.frame.bind(bones);
    this.gaze.reset();
    this.imported.clear();
    this.stateAnimation?.reset();
    this.face.mouth = 0;
    this.gestures.clear();
  }

  playGesture(kind, now, rules = {}) {
    this.imported.clear();
    this.gestures.clear();
    this.gestures.request(kind, now, rules.repeatCount ?? 1, rules.heightOffsetCm ?? 0);
    this.gestureIntensity = rules.intensity ?? 1;
  }

  playClip(clip, start, rules = {}, rate = 1) {
    this.gestures.clear();
    this.imported.play(
      clip,
      this.vrm,
      start,
      rules.repeatCount ?? 1,
      rules.heightOffsetCm ?? 0,
      rate,
    );
  }

  createStateAnimation({ state, allowed, now, find, load, onError }) {
    this.stateAnimation = new StateAnimation({
      state,
      allowed,
      now,
      play: async (id, valid, phase) => {
        try {
          const item = find(id);
          if (!item) throw new Error('State animation is unavailable: ' + id);
          const clip = item.system
            ? await loadVRMA(exportGestureVRMA(this.vrm, item.kind, item.rules.intensity ?? 1))
            : await load(item);
          if (!valid()) return false;
          this.stateMotion.playState(clip, this.vrm, now(), phase, item.rules.heightOffsetCm ?? 0);
          return { duration: clip.duration };
        } catch (error) {
          if (valid()) onError(error);
          return false;
        }
      },
      transition: (duration) => this.stateMotion.returnToIdle(now(), duration),
      stop: () => this.stateMotion.clear(),
    });
    return this.stateAnimation;
  }

  startSpeech() {
    this.playedCues = new WeakSet();
  }

  resetSpeech() {
    this.startSpeech();
    this.emojiActive = false;
  }

  updateSpeech({
    speech,
    emotions,
    dt,
    gesture,
    danceFace,
    lipSync,
    expressions,
    canPlay,
    play,
    stop,
  }) {
    const { playing, clip, time, cues, elapsed, duration } = speech;
    const target = speech.mouth ?? lipSync?.sample(clip, time, playing) ?? 0;
    const face = emotions
      ? (speech.face ?? expressions?.sample(cues, elapsed, duration, playing))
      : null;
    const dance =
      emotions &&
      !face &&
      !gesture &&
      !playing &&
      !this.imported.playing &&
      !this.stateMotion.playing
        ? danceFace
        : null;
    this.face.update(this.vrm, dt, playing, target, face, gesture, dance);
    if (!playing && this.emojiActive) {
      this.emojiActive = false;
      stop();
    }
    if (!playing || !Number.isFinite(duration) || !expressions) return;
    for (const cue of cues || []) {
      if (!cue.animation || this.playedCues.has(cue)) continue;
      const age = elapsed - expressions.cueStart(cue, duration);
      if (age < 0) continue;
      this.playedCues.add(cue);
      if (age > 0.5 || this.emojiPending || gesture || this.imported.playing || !canPlay())
        continue;
      this.emojiPending = true;
      Promise.resolve(play(cue.animation))
        .then((ok) => {
          if (ok) this.emojiActive = true;
        })
        .finally(() => {
          this.emojiPending = false;
        });
    }
  }

  updatePose({
    camera,
    dt,
    now,
    gesture,
    systemItems,
    moving,
    thinking,
    lookAt,
    music = {},
    musicClip = false,
    musicLegs,
    testStart = null,
    returnDuration = 1,
  }) {
    const {
      frame: poseFrame,
      bones,
      vrm,
      gestures,
      imported: importedMotion,
      gaze,
      stateMotion,
    } = this;
    const intensity = systemItems
      ? systemGestureIntensity(systemItems, gesture)
      : (this.gestureIntensity ?? 1);
    this.time += dt;
    const time = this.time;
    poseFrame.capture();
    poseFrame.restore();
    applyIdlePose(bones, time, moving, thinking, gesture, music.weight);
    const liveIdle = poseFrame.captureIdle();
    applyArmPose(bones, gesture?.kind === 'wave' ? gesture.age : null, gesture?.side, intensity);
    applyGesturePose(bones, gesture, intensity);
    if (music.rotations) applyMusicPose(bones, music.rotations);
    musicLegs?.applyRoot(music.lowerBody);
    if (gesture && bones.hips)
      bones.hips.position.y += ((gesture.heightOffsetCm ?? 0) / 100) * gesture.weight;
    poseFrame.convertToModelAxes(vrm.meta.metaVersion);
    // Solve the moving dance base before blending in authored legs. Solving after
    // playback would overwrite the clip's legs and prevent a full-body crossfade.
    if (musicClip) musicLegs?.solve(music.lowerBody);
    const imported = importedMotion.playing || stateMotion.playing;
    stateMotion.apply(now, liveIdle);
    importedMotion.apply(now, musicClip ? null : liveIdle, musicClip);
    gaze.update({
      vrm,
      bones,
      camera,
      enabled: lookAt,
      gesture,
      imported,
      dance: music.gaze,
      dt,
    });
    // Let standalone clips follow fast keyframes with less inter-frame lag.
    const smoothingRate = importedMotion.playing && !musicClip ? 24 : 14;
    const blend = 1 - Math.exp(-dt * smoothingRate * (music.rate || 1));
    if (!stateMotion.playing) poseFrame.blend(blend);
    if (!musicClip) musicLegs?.solve(music.lowerBody);
    // Music clips already crossfade against the live dance through their envelope.
    // Keep one source so the common transition does not freeze it for another ramp.
    const motionSource =
      importedMotion.playing && !musicClip
        ? `clip:${importedMotion.start}`
        : stateMotion.playing
          ? `state:${stateMotion.start}`
          : gesture
            ? gestures.current
            : testStart !== null
              ? `test:${testStart}`
              : music.rotations
                ? 'music'
                : 'idle';
    if (stateMotion.playing) {
      poseFrame.source = motionSource;
      poseFrame.transitionAt = null;
    } else poseFrame.transition(motionSource, now, motionSource === 'idle' ? returnDuration : 1);
  }
}
