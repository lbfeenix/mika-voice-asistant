export const CAMERA_HEAD_HOLD_MS = 400;
// Approximate image-plane width divided by focal length at the PIXY's widest setting.
export const PIXY_IMAGE_PLANE_WIDTH = 1.32;

// Confirm only continuous observations; unavailable video never means departure.
export class CameraPresenceState {
  constructor({ arrivalSeconds, departureSeconds, onChange = () => {}, onEvent = () => {} }) {
    Object.assign(this, { arrivalSeconds, departureSeconds, onChange, onEvent });
    this.confirmed = null;
    this.candidate = null;
    this.state = 'unknown';
  }

  unavailable() {
    this.candidate = null;
    this.state = 'unknown';
    this.onChange(this.state);
  }

  observe(present, now) {
    if (this.candidate?.present !== present) this.candidate = { present, since: now };
    const delay = present ? this.arrivalSeconds : this.departureSeconds;
    if (now - this.candidate.since < delay * 1000) return;
    const previous = this.confirmed;
    this.confirmed = present;
    const state = present ? 'present' : 'absent';
    if (state !== this.state) {
      this.state = state;
      this.onChange(state);
    }
    if (previous !== present && (present || previous !== null))
      this.onEvent(present ? 'person-present' : 'person-absent');
  }
}
