/* Deterministic face cues from emoji; never changes the displayed chat text. */
(function (root) {
  'use strict';
  const mappings = () =>
    root.HlasSettings?.get('emojiMappings') ??
    (typeof module !== 'undefined'
      ? require('../config.defaults.json').settings.emojiMappings
      : []);
  const ascii = /(?<![\p{L}\p{N}_:/])(?:[:;=][-^']?[)(DPpOo]|<3)(?![\p{L}\p{N}_])/gu;
  const symbols =
    /(?:[#*0-9]\uFE0F?\u20E3)|[\u{1F000}-\u{1FAFF}\u2600-\u27BF\u200D\uFE0E\uFE0F\u20E3]/gu;
  function parse(text, configuredMappings = mappings()) {
    let clean = '',
      offset = 0;
    const pending = [];
    const normalize = (token) =>
      token.replace(/[\uFE0E\uFE0F\u{1F3FB}-\u{1F3FF}]/gu, '').replace(/\u200D[♂♀]/gu, '');
    const rules = configuredMappings.filter((rule) => rule.enabled);
    const configured = rules.flatMap((rule) => rule.tokens).sort((a, b) => b.length - a.length);
    const escaped = configured.map((token) => token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const tokens = new RegExp([ascii.source, ...escaped, symbols.source].join('|'), 'gu');
    for (const match of text.matchAll(tokens)) {
      const token = match[0];
      if (
        /^[\x00-\x7F]+$/.test(token) &&
        (/[\p{L}\p{N}_:/]$/u.test(text.slice(0, match.index)) ||
          /^[\p{L}\p{N}_]/u.test(text.slice(match.index + token.length)))
      )
        continue;
      clean += text.slice(offset, match.index);
      offset = match.index + token.length;
      const rule = rules.find((rule) =>
        rule.tokens.some((value) => normalize(value) === normalize(token)),
      );
      if (rule)
        pending.push({ emotion: rule.emotion, animation: rule.animation, position: clean.length });
      clean += ' ';
    }
    clean += text.slice(offset);
    return {
      text: clean.replace(/\s+/g, ' ').trim(),
      cues: pending.map((c) => ({
        emotion: c.emotion,
        animation: c.animation,
        at: c.position / Math.max(1, clean.length),
      })),
    };
  }
  const cueStart = (cue, duration) => Math.min(cue.at * duration, Math.max(0, duration - 0.9));
  function sample(cues, time, duration, playing) {
    if (
      !playing ||
      !Number.isFinite(time) ||
      !Number.isFinite(duration) ||
      duration <= 0 ||
      time < 0 ||
      time >= duration
    )
      return null;
    let result = null;
    for (const cue of cues || []) {
      const start = cueStart(cue, duration),
        age = time - start;
      if (age >= 0)
        result =
          age < 2
            ? { emotion: cue.emotion, weight: Math.min(1, age / 0.15, (2 - age) / 0.3) }
            : null;
    }
    return result;
  }
  const api = { parse, sample, cueStart };
  root.AvatarExpressions = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window === 'undefined' ? globalThis : window);
