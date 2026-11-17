// Text routing only: all recognition happens locally before this decides what
// may be handed to the chat. Prefix matching avoids activation by a quoted name.
class VoiceRouting {
  constructor({ wake = 'Ahoj', stop = 'Konec', address = 'Miko', timeoutMs = 20000 } = {}) {
    this.address = address.trim();
    this.timeoutMs = timeoutMs === 0 ? Infinity : timeoutMs;
    const starts = VoiceRouting.phrases(wake),
      ends = VoiceRouting.phrases(stop);
    const addressed = (phrases) => [
      ...new Set(
        phrases.flatMap((phrase) => [`${phrase} ${this.address}`, `${this.address} ${phrase}`]),
      ),
    ];
    this.wakePhrases = addressed(starts);
    this.stopPhrases = addressed(ends);
    this.wake = this.wakePhrases[0] || this.address;
    this.stop = this.stopPhrases[0] || this.address;
    this.deadline = 0;
    this.pausedAt = null;
    if (
      !VoiceRouting.tokens(address).length ||
      starts.length > 10 ||
      ends.length > 10 ||
      [...starts, ...ends].some(
        (phrase) => phrase.length > 80 || !VoiceRouting.tokens(phrase).length,
      ) ||
      [...this.wakePhrases, ...this.stopPhrases].some(
        (phrase) => VoiceRouting.tokens(phrase).length > 20,
      )
    )
      throw new Error('Enter short start and stop phrases.');
    const prefix = (x, y) => x.every((token, i) => token.word === y[i]?.word);
    if (
      this.wakePhrases.some((start) =>
        this.stopPhrases.some((end) => {
          const x = VoiceRouting.tokens(start),
            y = VoiceRouting.tokens(end);
          return prefix(x, y) || prefix(y, x);
        }),
      )
    )
      throw new Error('Start and stop phrases must not overlap.');
  }
  static phrases(text) {
    return [
      ...new Set(
        text
          .split(/\r?\n/)
          .map((phrase) => phrase.trim())
          .filter(Boolean),
      ),
    ];
  }
  static tokens(text) {
    return [...text.matchAll(/[\p{L}\p{N}]+/gu)].map((match) => ({
      word: match[0].toLocaleLowerCase('cs').normalize('NFD').replace(/\p{M}/gu, ''),
      end: match.index + match[0].length,
    }));
  }
  static afterPrefix(text, phrase) {
    const source = VoiceRouting.tokens(text),
      target = VoiceRouting.tokens(phrase);
    if (
      !target.length ||
      source.length < target.length ||
      !target.every((t, i) => t.word === source[i].word)
    )
      return null;
    return text
      .slice(source[target.length - 1].end)
      .replace(/^[\s,.:;!?—–-]+/u, '')
      .trim();
  }
  reset() {
    this.deadline = 0;
    this.pausedAt = null;
  }
  afterWake(text) {
    return this.afterPhrases(text, this.wakePhrases);
  }
  afterStop(text) {
    return this.afterPhrases(text, this.stopPhrases);
  }
  afterPhrases(text, phrases) {
    // Prefer the longest alternative so a shorter prefix cannot enter the question.
    for (const phrase of [...phrases].sort(
      (a, b) => VoiceRouting.tokens(b).length - VoiceRouting.tokens(a).length,
    )) {
      const rest = VoiceRouting.afterPrefix(text, phrase);
      if (rest !== null) return rest;
    }
    return null;
  }
  pause(now) {
    if (this.pausedAt === null) this.pausedAt = now;
  }
  resume(now) {
    if (this.pausedAt !== null) {
      if (this.deadline > this.pausedAt) this.deadline += now - this.pausedAt;
      this.pausedAt = null;
    }
  }
  expire(now) {
    if (this.deadline && this.pausedAt === null && now >= this.deadline) {
      this.reset();
      return true;
    }
    return false;
  }
  route(text, now = Date.now()) {
    this.expire(now);
    if (this.afterStop(text) !== null) {
      this.reset();
      return { kind: 'stop' };
    }
    const remainder = this.afterWake(text);
    if (remainder !== null) {
      this.deadline = now + this.timeoutMs;
      if (!remainder) return { kind: 'wake' };
      return { kind: 'question', text: remainder };
    }
    const command = VoiceRouting.afterPrefix(text, this.address);
    const active = this.deadline > (this.pausedAt ?? now);
    if (command || (active && command === null && VoiceRouting.tokens(text).length)) {
      if (active) this.deadline = now + this.timeoutMs;
      return { kind: 'question', text: command || text.trim() };
    }
    return { kind: 'ignore' };
  }
}
if (typeof module !== 'undefined') module.exports = VoiceRouting;
