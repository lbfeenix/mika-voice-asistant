const LIMIT = Math.PI / 6;

// A separate world-space heading keeps the feet and authored clips facing together.
export class MusicDanceTurn {
  constructor(random = Math.random) {
    this.random = random;
    this.reset();
  }

  reset() {
    this.angle = 0;
    this.from = 0;
    this.target = 0;
    this.elapsed = 0;
    this.duration = 0;
    this.hold = 0;
    this.direction = this.random() < 0.5 ? -1 : 1;
    this.active = false;
  }

  sample(dt, active, strength = 1) {
    if (active) {
      if (!this.active) {
        this.target = this.angle;
        this.duration = 0;
        this.hold = 0;
        this.elapsed = 0;
      }
      // Pause both the path and its smoothing when the dancer barely moves.
      const movementDt = dt * Math.max(0, Math.min(1, strength));
      this.elapsed += movementDt;
      if (this.elapsed >= this.duration + this.hold) {
        this.from = this.target;
        this.target = this.direction * LIMIT * (1 / 6 + (5 / 6) * this.random());
        this.direction *= -1;
        this.duration = 10 + this.random() * 8;
        this.hold = 1 + this.random() * 4;
        this.elapsed = 0;
      }
      const t = Math.min(1, this.elapsed / this.duration);
      const ease = t * t * t * (10 + t * (-15 + 6 * t));
      const heading = this.from + (this.target - this.from) * ease;
      this.angle += (heading - this.angle) * (1 - Math.exp(-movementDt * 4));
    } else {
      this.angle *= Math.exp(-dt * 2);
      if (Math.abs(this.angle) < 0.00001) this.angle = 0;
    }
    this.active = active;
    return this.angle;
  }
}
