import { TempoMemory } from './music-tempo-memory.mjs';
import { musicTiming } from './music-timing.mjs';
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const TAU = Math.PI * 2;

// Renderer-independent music parameters; a separate rig adapter solves the legs.
export class MusicDance {
  constructor() {
    this.running = false;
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
  configure({ running = false, dance = false, intensity = 1, rhythm = 'every', timing = {} } = {}) {
    this.running = !!running;
    const enabled = !!running && !!dance;
    if (!enabled && this.enabled) {
      this.features = null;
      this.received = -Infinity;
      this.lastOnset = -Infinity;
      this.lastAudible = -Infinity;
      this.audibleFeatures = null;
      this.tempoMemory.reset();
      this.pair = null;
      this.pairMotion = null;
    }
    this.enabled = enabled;
    this.intensity = Number.isFinite(Number(intensity)) ? clamp(Number(intensity), 0.25, 2) : 1;
    this.rhythm = rhythm === 'half' ? 'half' : 'every';
    this.timing = musicTiming(timing);
    this.tempoMemory.configure(this.timing);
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
  }
  sample(now, { blocked = false, available = true } = {}) {
    const elapsed = this.lastTime === null ? 1 / 60 : Math.max(0, now - this.lastTime);
    if (elapsed > 0.25) {
      this.weight = 0;
      this.confidence = 0;
      this.drop = 0;
      this.dropVelocity = 0;
      this.palmRoll = 0;
      this.elbowTurn = 0;
      this.pair = null;
      this.pairMotion = null;
      this.phaseCorrection = 0;
    }
    this.lastTime = now;
    const dt = Math.min(0.05, elapsed);
    const fresh = !!this.features && now >= this.received && now - this.received <= 0.65;
    // Brief gaps between beats must not alternate dance and idle poses. Keep
    // their last audible energy/bands; genuine silence and stale input still fade.
    const audible = fresh && now >= this.lastAudible && now - this.lastAudible < 0.25;
    const features = audible ? this.audibleFeatures : this.features;
    const remembered = this.tempoMemory.read(now);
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
    this.frequency +=
      ((tempo || remembered.held ? remembered.bpm / 60 : 1.3) - this.frequency) * smooth;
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
    const rate = this.rhythm === 'every' ? 2 : 1;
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
      this.drop = 0;
      this.dropVelocity = 0;
      this.palmRoll = 0;
      this.elbowTurn = 0;
      this.pair = null;
      this.pairMotion = null;
      return { rotations: null, weight: 0, reason };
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
    if (!this.pair || newPair || remembered.quiet)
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
    const energy = remembered.quiet || !audible ? Math.min(pair.energy, this.energy) : pair.energy;
    const bodyAmount = this.weight * Math.sqrt(energy) * this.intensity * confidenceGain;
    const amount = bodyAmount * 1.5,
      accent = pair.accent * pulse;
    // Mirrored local Y bends both normalized forearms toward the model front.
    // Follow actual dance strength, including energy/confidence and fade-out.
    const elbowTarget = clamp(0.65 * amount, 0, Math.PI / 4);
    this.elbowTurn += (elbowTarget - this.elbowTurn) * (1 - Math.exp(-dt / 0.12));
    const elbowForward = this.elbowTurn;
    // Wrist roll needs a larger gain to remain visible at typical music levels.
    const palmUp = clamp(1.35 * amount, 0, Math.PI / 4);
    this.palmRoll += (palmUp - this.palmRoll) * (1 - Math.exp(-dt / 0.16));
    const rotations = {
      spine: [0, 0, sway * 0.1 * amount],
      chest: [
        (0.025 * pulse + 0.035 * accent * pair.bass) * amount,
        twist * 0.09 * amount,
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
      rotations[side + 'Shoulder'] = [0, 0, -sign * (pulse * 0.025 + accent * 0.025) * amount];
      // Keep elbows close to the ribs and slightly behind the shoulders.
      rotations[side + 'UpperArm'] = [
        0.04 * amount,
        sign * (0.03 + 0.02 * armPulse) * amount,
        -sign * (0.1 + 0.06 * armPulse + 0.04 * pair.treble) * amount,
      ];
      rotations[side + 'LowerArm'] = [
        0,
        sign * elbowForward,
        -sign * (0.16 + 0.07 * armPulse) * amount,
      ];
      // Local X follows the forearm; turn the palms upward without wrist flexion.
      rotations[side + 'Hand'] = [-this.palmRoll, 0, 0];
    }
    // A broad two-beat dip has a flat, smooth bottom. Onset accents stay in the
    // upper body rather than kicking the pelvis down on every detected transient.
    const dip = 0.5 - 0.5 * Math.cos(bodyPhase * 2),
      squat = 1 - (1 - dip) ** 2;
    const targetDrop =
      0.012 * this.weight * confidenceGain +
      0.085 * Math.tanh(((0.02 + 0.045 * squat) * bodyAmount) / 0.085);
    // Exact critically damped response for a constant target within this frame.
    const omega = 14 * rate,
      delta = this.drop - targetDrop,
      step = (this.dropVelocity + omega * delta) * dt,
      decay = Math.exp(-omega * dt);
    this.drop = targetDrop + (delta + step) * decay;
    this.dropVelocity = (this.dropVelocity - omega * step) * decay;
    return {
      rotations,
      weight: this.weight,
      rate,
      reason,
      lowerBody: {
        stance: clamp(this.weight) * 0.045 * confidenceGain,
        drop: this.drop,
        sway: clamp(sway * 0.035 * bodyAmount, -0.05, 0.05),
        twist: twist * 0.1 * bodyAmount,
        roll: sway * 0.045 * bodyAmount,
      },
    };
  }
}

export function applyMusicPose(bones, rotations) {
  for (const [name, [x, y, z]] of Object.entries(rotations || {})) {
    const rotation = bones[name]?.rotation;
    if (rotation) {
      rotation.x += x;
      rotation.y += y;
      rotation.z += z;
    }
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
