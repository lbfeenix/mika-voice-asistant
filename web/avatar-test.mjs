export class AvatarTest {
  constructor() {
    this.clear();
  }
  clear() {
    this.startTime = null;
    this.step = -1;
  }
  start(now, gestures) {
    this.startTime = now;
    this.step = 0;
    gestures.request('wake', now);
  }
  update(now, gestures) {
    if (this.startTime === null) return false;
    const age = now - this.startTime;
    if (age >= 6.8) {
      this.clear();
      return true;
    }
    if (age >= 5.6 && this.step < 2) {
      gestures.request('nod', this.startTime + 5.6);
      this.step = 2;
    } else if (age >= 2.8 && this.step < 1) {
      gestures.request('question-end', this.startTime + 2.8);
      this.step = 1;
    }
    return false;
  }
}
