// Timing and selection only; speech, storage and avatar ownership stay outside.
(function (root) {
  'use strict';
  class RemarkScheduler {
    constructor(random = Math.random) {
      this.random = random;
      this.nextAt = null;
      this.lastId = null;
      this.played = new Map();
    }
    reset() {
      this.nextAt = null;
    }
    static quiet(minute, start, end) {
      if (start === end) return true;
      return start < end ? minute >= start && minute < end : minute >= start || minute < end;
    }
    tick(now, { enabled, allowed, minMinutes, maxMinutes, repeatMinutes, quiet = false }, items) {
      if (
        !enabled ||
        !allowed ||
        quiet ||
        !items.length ||
        !Number.isFinite(minMinutes) ||
        !Number.isFinite(maxMinutes) ||
        minMinutes < 1 / 60 ||
        maxMinutes < minMinutes ||
        maxMinutes > 1440 ||
        !Number.isFinite(repeatMinutes) ||
        repeatMinutes < 1 / 60 ||
        repeatMinutes > 10080
      ) {
        this.reset();
        return null;
      }
      const schedule = () => {
        this.nextAt = now + (minMinutes + this.random() * (maxMinutes - minMinutes)) * 60000;
      };
      if (this.nextAt === null) {
        schedule();
        return null;
      }
      if (now < this.nextAt) return null;
      schedule();
      const eligible = items.filter(
        (item) => now - (this.played.get(item.id) ?? -Infinity) >= repeatMinutes * 60000,
      );
      const alternatives = eligible.filter((item) => item.id !== this.lastId),
        choices = alternatives.length ? alternatives : eligible;
      return choices.length
        ? choices[Math.min(choices.length - 1, Math.floor(this.random() * choices.length))]
        : null;
    }
    mark(id, now) {
      this.played.set(id, now);
      this.lastId = id;
      this.reset();
    }
  }
  root.RemarkScheduler = RemarkScheduler;
  if (typeof module !== 'undefined') module.exports = RemarkScheduler;
})(typeof window === 'undefined' ? globalThis : window);
