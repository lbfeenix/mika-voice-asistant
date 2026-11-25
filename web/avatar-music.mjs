import { TempoMemory } from './music-tempo-memory.mjs';
import { musicTiming } from './music-timing.mjs';
import { MusicChoreography } from './music-choreography.mjs';
import { MusicDancePhrasing } from './music-dance-phrasing.mjs';
import { MusicDanceStyle } from './music-dance-style.mjs';
import { MusicDanceRhythm } from './music-dance-rhythm.mjs';
import { MusicDanceTurn } from './music-dance-turn.mjs';
import catalog from './dance-motifs.json' with { type: 'json' };
import { Quaternion, Vector3 } from 'three';
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const TAU = Math.PI * 2;

// Renderer-independent music parameters; a separate rig adapter solves the legs.
export class MusicDance {
  constructor({ choreography, random = Math.random } = {}) {
    this.automaticRhythm = new MusicDanceRhythm(random);
    this.style = new MusicDanceStyle((choreography === undefined ? catalog : choreography)?.styles);
    this.choreography = new MusicChoreography(choreography);
    this.phrasing = new MusicDancePhrasing(
      choreography === undefined ? undefined : (choreography?.phrasing ?? {}),
    );
    this.running = false;
    this.turn = new MusicDanceTurn();
    this.randomTurning = false;
    this.enabled = false;
    this.intensity = 1;
    this.rhythm = 'every';
    this.features = null;
    this.received = -Infinity;
    this.lastOnset = -Infinity;
    this.lastTime = null;
    this.cycle = 0;
    this.frequency = 1.3;
    this.phaseCorrection = 0;
    this.lastAudible = -Infinity;
    this.audibleFeatures = null;
    this.weight = 0;
    this.energy = 0;
    this.bass = 0;
    this.treble = 0;
    this.accent = 0;
    this.confidence = 0;
    this.drop = 0;
    this.dropVelocity = 0;
    this.palmRoll = 0;
    this.elbowTurn = 0;
    this.timing = musicTiming();
    this.tempoMemory = new TempoMemory();
    this.pair = null;
    this.pairMotion = null;
    this.motionCycle = 0;
  }
  configure({
    running = false,
    dance = false,
    intensity = 1,
    rhythm = 'every',
    randomTurning = false,
    timing = {},
  } = {}) {
    this.running = !!running;
    this.randomTurning = !!randomTurning;
    const enabled = !!running && !!dance;
    if (!enabled && this.enabled) {
      this.features = null;
      this.received = -Infinity;
      this.lastOnset = -Infinity;
      this.lastAudible = -Infinity;
      this.audibleFeatures = null;
      this.tempoMemory.reset();
      this.style.reset();
      this.phrasing.reset();
      this.pair = null;
      this.pairMotion = null;
    }
    this.enabled = enabled;
    this.intensity = Number.isFinite(Number(intensity)) ? clamp(Number(intensity), 0.25, 2) : 1;
    const nextRhythm = ['auto', 'half'].includes(rhythm) ? rhythm : 'every';
    if (!enabled || nextRhythm !== this.rhythm) this.automaticRhythm.reset();
    this.rhythm = nextRhythm;
    this.timing = musicTiming(timing);
    this.tempoMemory.configure(this.timing);
  }
  get effectiveRhythm() {
    return this.rhythm === 'auto' ? this.automaticRhythm.rhythm : this.rhythm;
  }
  receive(features, now) {
    if (!this.enabled || !features || !Number.isFinite(now) || !Number.isFinite(features.energy))
      return;
    this.features = features;
    this.received = now;
    if (!features.silent && features.energy > 0.015) {
      this.lastAudible = now;
      this.audibleFeatures = features;
    }
    this.tempoMemory.update(features, now);
    if (features.onset) this.lastOnset = now;
  }
  pause() {
    this.automaticRhythm.reset();
    this.turn.reset();
    this.style.suspend();
    this.weight = 0;
    this.lastTime = null;
    this.confidence = 0;
    this.drop = 0;
    this.dropVelocity = 0;
    this.palmRoll = 0;
    this.elbowTurn = 0;
    this.pair = null;
    this.pairMotion = null;
    this.phaseCorrection = 0;
    this.choreography.reset();
    this.phrasing.reset();
  }
  sample(now, { blocked = false, available = true } = {}) {
    const elapsed = this.lastTime === null ? 1 / 60 : Math.max(0, now - this.lastTime);
    if (elapsed > 0.25) {
      this.automaticRhythm.reset();
      this.turn.reset();
      this.weight = 0;
      this.confidence = 0;
      this.drop = 0;
      this.dropVelocity = 0;
      this.palmRoll = 0;
      this.elbowTurn = 0;
      this.pair = null;
      this.pairMotion = null;
      this.phaseCorrection = 0;
      this.choreography.reset();
      this.phrasing.reset();
    }
    this.lastTime = now;
    const dt = Math.min(0.05, elapsed);
    const fresh = !!this.features && now >= this.received && now - this.received <= 0.65;
    const style = this.style.update(now, {
      audible: fresh && !this.features.silent && this.features.energy > 0.015,
      allowed: this.enabled && available && !blocked,
    });
    const remembered = this.tempoMemory.read(now);
    // A musical break can be classified as silence. Coast on the last audible
    // energy while tempo memory applies the configured hold/fade. Lost capture
    // and an explicit stop still release the dance normally.
    const coasting =
      fresh && remembered.held && remembered.confidence > 0 && !!this.audibleFeatures;
    const quiet = remembered.quiet && !coasting;
    const audible =
      fresh && ((now >= this.lastAudible && now - this.lastAudible < 0.25) || coasting);
    const features = audible
      ? this.features.silent || now - this.lastAudible < 0.25
        ? this.audibleFeatures
        : this.features
      : this.features;
    const validTempo = audible && Number.isFinite(remembered.bpm);
    const confidence = validTempo ? remembered.confidence : 0;
    const clearBeat =
      validTempo &&
      !remembered.quiet &&
      Number.isFinite(features.bpm) &&
      Number.isFinite(features.confidence) &&
      features.confidence >= 0.6;
    const target = this.enabled && available && !blocked && audible ? 1 : 0;
    const attackScale = this.timing.attack / 0.3,
      releaseScale = this.timing.release / 0.5;
    const release = blocked ? 0.25 : 0.25 * releaseScale;
    this.weight +=
      (target - this.weight) *
      (1 - Math.exp(-dt / (target ? (clearBeat ? 0.08 : 0.45) * attackScale : release)));
    const smooth = 1 - Math.exp(-dt * 5);
    const energyBlend = 1 - Math.exp(-dt / (audible ? 0.2 : 0.2 * releaseScale));
    this.energy += (clamp(audible ? features.energy : 0) - this.energy) * energyBlend;
    const band = (name) =>
      Number.isFinite(features?.bands?.[name]) ? clamp(features.bands[name]) : 0;
    this.bass += (band('bass') - this.bass) * smooth;
    this.treble += (band('treble') - this.treble) * smooth;
    // Lose amplitude faster than it returns; confidence jitter must not pump the pose.
    this.confidence +=
      (confidence - this.confidence) *
      (1 -
        Math.exp(
          -dt /
            (confidence < this.confidence
              ? target
                ? 0.25
                : release
              : (clearBeat ? 0.12 : 0.8) * attackScale),
        ));
    const confidenceGain = 0.08 + 0.92 * this.confidence ** 2;
    const tempo = validTempo && confidence >= 0.35;
    // Coast at the remembered speed during the grace period, then slow with
    // the same decay as movement strength. Expiry must not restore a fast idle
    // cadence, and a newly confirmed beat keeps its real BPM and phase.
    const restingBpm = 40;
    const movementBpm =
      validTempo && (remembered.held || confidence >= 0.5)
        ? restingBpm + (remembered.bpm - restingBpm) * (remembered.decay ?? 1)
        : restingBpm;
    this.frequency += (movementBpm / 60 - this.frequency) * smooth;
    let advance = TAU * this.frequency * dt;
    this.cycle += advance;
    let correctionTarget = 0;
    if (tempo && Number.isFinite(remembered.phase)) {
      const targetPhase = TAU * remembered.phase;
      const delta = Math.atan2(
        Math.sin(targetPhase - this.cycle),
        Math.cos(targetPhase - this.cycle),
      );
      correctionTarget = clamp(
        delta * 3,
        -TAU * this.frequency * 0.25,
        TAU * this.frequency * 0.25,
      );
    }
    // Correct the grid through a bounded, eased speed change. A new beat estimate
    // must never reverse the dancer or snap the head onto a different phase.
    this.phaseCorrection += (correctionTarget - this.phaseCorrection) * (1 - Math.exp(-dt * 6));
    const correction = this.phaseCorrection * dt;
    this.cycle += correction;
    advance += correction;
    this.cycle = (this.cycle + TAU * 4) % (TAU * 4);
    if (this.rhythm === 'auto')
      this.automaticRhythm.sample(
        dt,
        advance,
        this.features?.energy,
        target > 0 && fresh,
        (this.cycle / TAU) % 1,
        { clearBeat },
      );
    const rate = this.effectiveRhythm === 'every' ? 2 : 1;
    // Integrate a separate movement phase: switching style changes speed while
    // retaining the current pose and the source BPM/beat phase.
    this.motionCycle += advance * rate;
    // Ease a live style change back onto the source beat grid. Limit the speed
    // correction so phase alignment cannot reverse or snap the movement.
    const phaseError =
      Math.atan2(
        Math.sin((this.cycle * rate - this.motionCycle) / 4),
        Math.cos((this.cycle * rate - this.motionCycle) / 4),
      ) * 4;
    this.motionCycle +=
      clamp(phaseError * 1.5, -TAU * this.frequency * 0.3, TAU * this.frequency * 0.3) * dt;
    const newPair = this.motionCycle >= TAU * 4 || this.motionCycle < 0;
    this.motionCycle = (this.motionCycle + TAU * 4) % (TAU * 4);
    const reason = !this.enabled
      ? 'Music movement is off.'
      : !available
        ? 'Music movement is paused while the avatar is hidden.'
        : blocked
          ? 'Music movement is paused for another action.'
          : !audible
            ? 'Music movement is waiting for audible music.'
            : remembered.held && remembered.confidence > 0.1
              ? 'Moving to the remembered tempo.'
              : 'Moving to the music.';
    // Priority actions receive their own pose immediately. The avatar's common
    // quaternion blend handles the transition from the previously rendered pose.
    if (blocked || !available || this.weight < 0.001) {
      const heading = this.turn.sample(dt, false);
      this.drop = 0;
      this.dropVelocity = 0;
      this.palmRoll = 0;
      this.elbowTurn = 0;
      this.pair = null;
      this.pairMotion = null;
      this.choreography.reset();
      this.phrasing.reset();
      return { rotations: null, weight: 0, reason, heading };
    }
    const bodyPhase = this.motionCycle / 4;
    // Match the torso/head pulse to the squat cadence. Using the full movement
    // phase adds an extra nod between beats, which looks like head shaking.
    const sway = Math.sin(bodyPhase),
      twist = sway,
      pulse = (0.5 + 0.5 * Math.cos(bodyPhase * 2)) ** 2;
    const onsetAccent = fresh ? Math.exp(-Math.max(0, now - this.lastOnset) * 9) : 0;
    this.accent += (onsetAccent - this.accent) * (1 - Math.exp(-dt * 20));
    // One shared energy/band sample drives a complete left/right pair. Quiet
    // passages bypass this hold, and confidence still fades continuously.
    if (!this.pair || newPair || quiet)
      this.pair = {
        energy: !this.pair ? clamp(features?.energy ?? this.energy) : this.energy,
        bass: this.bass,
        treble: this.treble,
        accent: this.accent,
      };
    // Holding one target per pair preserves bilateral rhythm, but replacing it
    // directly snaps the pose at the strongest part of the head nod. Preserve
    // both value and velocity as the visible parameters approach the new target.
    this.pairMotion ??= { ...this.pair, velocity: { energy: 0, bass: 0, treble: 0, accent: 0 } };
    const pair = this.pairMotion,
      pairOmega = 20,
      pairDecay = Math.exp(-pairOmega * dt);
    for (const name of ['energy', 'bass', 'treble', 'accent']) {
      const delta = pair[name] - this.pair[name],
        step = (pair.velocity[name] + pairOmega * delta) * dt;
      pair[name] = this.pair[name] + (delta + step) * pairDecay;
      pair.velocity[name] = (pair.velocity[name] - pairOmega * step) * pairDecay;
    }
    const energy = quiet || !audible ? Math.min(pair.energy, this.energy) : pair.energy;
    // Preserve saved preset values while applying gains of 1, 1.5, 3 and 5.
    const movementIntensity =
      this.intensity <= 1
        ? this.intensity + 0.5
        : this.intensity <= 1.5
          ? this.intensity * 3 - 1.5
          : this.intensity * 4 - 3;
    const intensityGain = movementIntensity / this.intensity;
    const bodyAmount = this.weight * Math.sqrt(energy) * movementIntensity * confidenceGain;
    const turnStrength =
      clamp((bodyAmount - 0.25) / 0.25) * clamp((movementBpm * (rate / 2) - 60) / 30);
    const heading = this.turn.sample(dt, this.randomTurning && target > 0, turnStrength);
    const amount = bodyAmount * 1.5,
      accent = pair.accent * pulse;
    const motif = this.choreography.sample(
      dt,
      newPair,
      bodyPhase,
      bodyAmount,
      audible && !quiet ? clamp((this.confidence - 0.35) / 0.35) : 0,
      { energy: this.energy, active: audible && !quiet },
    );
    motif.arms *= style.arms;
    motif.shoulders *= style.shoulders;
    motif.shoulderAccent *= style.shoulders;
    motif.torsoCounterTurn *= style.torso;
    // Mirrored local Y turns both forearms forward and slightly inward past 90 degrees.
    // Follow actual dance strength, including energy/confidence and fade-out.
    const elbowTarget = clamp(3 * amount, 0, (110 * Math.PI) / 180);
    const elbowChange = (elbowTarget - this.elbowTurn) * (1 - Math.exp(-dt / 0.12));
    this.elbowTurn += clamp(elbowChange, -2 * dt, 2 * dt);
    const elbowForward = this.elbowTurn;
    // Wrist roll needs a larger gain to remain visible at typical music levels.
    const palmUp =
      clamp(1.35 * amount, 0, Math.PI / 4) - (Math.PI / 18) * clamp(elbowForward / (Math.PI / 2));
    const palmChange = (palmUp - this.palmRoll) * (1 - Math.exp(-dt / 0.16));
    this.palmRoll += clamp(palmChange, -2 * dt, 2 * dt);
    const rotations = {
      spine: [0, 0, sway * 0.1 * amount],
      chest: [
        (0.025 * pulse + 0.035 * accent * pair.bass) * amount,
        motif.torsoCounterTurn
          ? -Math.sin(bodyPhase - motif.torsoLag) * motif.torsoCounterTurn * bodyAmount
          : twist * 0.09 * amount,
        -sway * 0.045 * amount,
      ],
      head: [
        (0.025 * pulse + 0.025 * accent) * amount,
        -twist * 0.035 * amount,
        -sway * 0.04 * amount,
      ],
    };
    for (const side of ['left', 'right']) {
      const sign = side === 'left' ? -1 : 1,
        armPulse = 0.5 + 0.5 * Math.sin(bodyPhase + (sign * Math.PI) / 2);
      const armGain = 1 - sign * motif.armLead;
      // Keep the strongest presets from carrying the hands into the face.
      const armAmount = Math.min(amount, 3);
      rotations[side + 'Shoulder'] = [
        0,
        0,
        -sign * ((pulse * 0.025 + accent * 0.025) * amount + motif.shoulderAccent),
      ];
      rotations[side + 'Shoulder'][0] =
        motif.shoulders * armPulse * amount * (0.7 + 0.3 * pair.bass);
      // A small opposing shoulder swing carries the elbows forward and back.
      const shoulderSwing = (2 * armPulse - 1) * Math.min(0.09 * amount, Math.PI / 36);
      // Keep elbows close to the ribs and slightly behind the shoulders.
      rotations[side + 'UpperArm'] = [
        (0.04 + motif.arms * armPulse * (0.7 + 0.3 * pair.treble)) * armAmount * armGain +
          shoulderSwing * armGain,
        sign * (0.03 + 0.02 * armPulse) * armAmount,
        -sign * (0.1 + 0.06 * armPulse + 0.04 * pair.treble) * armAmount,
      ];
      rotations[side + 'LowerArm'] = [
        0,
        sign * elbowForward,
        -sign * (0.16 + 0.07 * armPulse) * armAmount * armGain,
      ];
      // Local X follows the forearm; turn the palms upward without wrist flexion.
      rotations[side + 'Hand'] = [-this.palmRoll, 0, 0];
      // Add a loose dance fist over the relaxed fingers, fading with the elbows.
      const grip = clamp(elbowForward / (Math.PI / 2));
      for (const finger of ['Index', 'Middle', 'Ring', 'Little']) {
        rotations[side + finger + 'Proximal'] = [0, 0, sign * (Math.PI / 15) * grip];
        rotations[side + finger + 'Intermediate'] = [0, 0, sign * (Math.PI / 9) * grip];
        rotations[side + finger + 'Distal'] = [0, 0, sign * (Math.PI / 15) * grip];
      }
      // Bring the thumb lightly over the index finger, outside the loose dance grip.
      rotations[side + 'ThumbMetacarpal'] = [0, 0, sign * 0.05 * grip];
      rotations[side + 'ThumbProximal'] = [0, -sign * 0.05 * grip, sign * 0.04 * grip];
      rotations[side + 'ThumbDistal'] = [0, 0, sign * 0.055 * grip];
    }
    const phrasing = this.phrasing.apply(rotations, {
      phase: motif.phrasePhase,
      amount,
      active:
        audible &&
        !quiet &&
        bodyAmount / intensityGain >= 0.2 &&
        this.confidence >= 0.6 &&
        motif.passage >= 0.5,
      beatsPerPair: 4 / rate,
      transitionGain: intensityGain,
      dt,
    });
    // A broad two-beat dip has a flat, smooth bottom. Onset accents stay in the
    // upper body rather than kicking the pelvis down on every detected transient.
    const dip = 0.5 - 0.5 * Math.cos(bodyPhase * 2),
      squat = 1 - (1 - dip) ** 2;
    const targetDrop =
      0.012 * this.weight * confidenceGain +
      0.085 * Math.tanh(((0.02 + 0.045 * squat) * bodyAmount * motif.squatGain) / 0.085);
    // Exact critically damped response for a constant target within this frame.
    const omega = 14 * rate,
      delta = this.drop - targetDrop,
      step = (this.dropVelocity + omega * delta) * dt,
      decay = Math.exp(-omega * dt);
    this.drop = targetDrop + (delta + step) * decay;
    this.dropVelocity = (this.dropVelocity - omega * step) * decay;
    return {
      rotations,
      heading,
      weight: this.weight,
      rate,
      motif: motif.id,
      style: style.id,
      phrasing,
      face: {
        smile: motif.face.smile * clamp(bodyAmount / 0.5),
        eyes: motif.face.eyes * clamp(bodyAmount / 0.5),
      },
      gaze: {
        side: motif.handLook >= 0 ? 'left' : 'right',
        weight: Math.abs(motif.handLook) * clamp(bodyAmount / 0.5),
        forward: motif.forwardLook * clamp(bodyAmount / 0.5),
      },
      reason,
      lowerBody: {
        stance: clamp(this.weight) * 0.045 * confidenceGain,
        drop: this.drop,
        sway: clamp(
          sway *
            (0.035 - 0.065 * clamp(motif.lift / 0.035 + motif.heel / 0.22) * motif.supportWeight) *
            bodyAmount,
          -0.05,
          0.05,
        ),
        twist: twist * 0.1 * bodyAmount,
        roll: sway * 0.045 * bodyAmount,
        feet: motif.feet,
      },
    };
  }
}

export function applyMusicPose(bones, rotations, forearmPitch = Math.PI / 18) {
  for (const [name, [x, y, z]] of Object.entries(rotations || {})) {
    const rotation = bones[name]?.rotation;
    if (rotation) {
      rotation.x += x;
      rotation.y += y;
      rotation.z += z;
    }
  }
  for (const side of ['left', 'right']) {
    const elbow = bones[side + 'LowerArm'];
    const hand = bones[side + 'Hand'];
    const turn = rotations?.[side + 'LowerArm']?.[1];
    if (!elbow?.parent || !hand || !Number.isFinite(turn) || !forearmPitch) continue;
    // Pitch the whole forearm downward without changing its horizontal heading.
    // A world-space axis accounts for the upper arm's lowered and animated pose.
    const direction = hand
      .getWorldPosition(new Vector3())
      .sub(elbow.getWorldPosition(new Vector3()));
    const axis = new Vector3(0, 1, 0).cross(direction);
    if (axis.lengthSq() < 1e-12) continue;
    const pitch = forearmPitch * clamp(Math.abs(turn) / (Math.PI / 2));
    const rotation = new Quaternion()
      .setFromAxisAngle(axis.normalize(), pitch)
      .multiply(elbow.getWorldQuaternion(new Quaternion()));
    elbow.quaternion.copy(
      elbow.parent.getWorldQuaternion(new Quaternion()).invert().multiply(rotation),
    );
    elbow.updateWorldMatrix(false, true);
  }
}

export function bindMusicDance(window, dance, now, onState = () => {}) {
  const state = (event) => {
    dance.configure(event.detail);
    onState(dance.enabled);
  };
  const frame = (event) => dance.receive(event.detail?.features, now());
  window.addEventListener('hlas:music-state', state);
  window.addEventListener('hlas:music-features', frame);
  return () => {
    window.removeEventListener('hlas:music-state', state);
    window.removeEventListener('hlas:music-features', frame);
    dance.configure();
  };
}
