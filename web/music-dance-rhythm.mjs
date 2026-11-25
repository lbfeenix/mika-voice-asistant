// Reserve half-time phrases for calm passages and music without a clear beat.
export class MusicDanceRhythm {
  constructor(random = Math.random) {
    this.random = random;
    this.reset();
  }

  reset() {
    this.rhythm = 'every';
    this.beats = 0;
    this.changedAt = 0;
    this.phase = null;
    this.energy = null;
    this.reference = null;
    this.quietSeconds = 0;
    this.halfEnergy = null;
    this.risingSeconds = 0;
  }

  sample(dt, advance, energy, active, phase = null, { clearBeat = true } = {}) {
    // Follow actual source-grid crossings, including after a paused decision clock.
    const phaseStep = Number.isFinite(phase)
      ? this.phase !== null && phase < this.phase
        ? 1
        : 0
      : null;
    this.phase = Number.isFinite(phase) ? phase : null;
    if (!active || dt <= 0 || !Number.isFinite(energy)) return this.rhythm;
    this.energy ??= energy;
    this.reference ??= energy;
    this.energy += (energy - this.energy) * (1 - Math.exp(-dt / 0.8));
    this.reference += (energy - this.reference) * (1 - Math.exp(-dt / 24));
    const relative = this.energy / Math.max(0.015, this.reference);
    const calm = relative < 0.8 || (!clearBeat && relative <= 1.05);
    this.quietSeconds = calm ? this.quietSeconds + dt : 0;
    // Ignore ordinary level fluctuations and short swells within one calm passage.
    this.risingSeconds =
      this.rhythm === 'half' && this.energy > this.halfEnergy * 1.5 ? this.risingSeconds + dt : 0;
    const previous = Math.floor(this.beats);
    this.beats += phaseStep ?? Math.max(0, advance) / (Math.PI * 2);
    const beat = Math.floor(this.beats);
    // A returning strong beat takes precedence over phrase length and randomness.
    // Use the current level so energy smoothing cannot prolong half time into a drop.
    if (clearBeat && energy >= this.reference * 0.85) {
      if (this.rhythm === 'half') this.changedAt = this.beats;
      this.rhythm = 'every';
      return this.rhythm;
    }
    if (beat === previous) return this.rhythm;

    const held = this.beats - this.changedAt;
    if (this.rhythm === 'half') {
      const rising = relative > 1.12 || this.energy > this.halfEnergy * 1.35;
      // Beatless passages have no phrase timeout: keep half time until the music changes.
      const changed = clearBeat ? rising : this.risingSeconds >= 1.5;
      if ((clearBeat && held >= 8) || (held >= 4 && changed)) {
        this.rhythm = 'every';
        this.changedAt = beat;
      }
    } else if (held >= (clearBeat ? 16 : 8) && beat % 8 === 0) {
      const chance = this.quietSeconds >= 1.5 ? (clearBeat ? 0.75 : 0.95) : 0;
      if (this.random() < chance) {
        this.rhythm = 'half';
        this.halfEnergy = this.energy;
        this.risingSeconds = 0;
        this.changedAt = beat;
      }
    }
    return this.rhythm;
  }
}
