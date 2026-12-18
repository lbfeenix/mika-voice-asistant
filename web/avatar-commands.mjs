export const commandText = (text) =>
  (
    String(text)
      .toLocaleLowerCase('cs')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .match(/[\p{L}\p{N}]+/gu) || []
  ).join(' ');

export function afterCommandPrefix(text, prefix) {
  const key = commandText(prefix);
  if (!key || !commandText(text).startsWith(key + ' ')) return '';
  const tokens = [...text.matchAll(/[\p{L}\p{N}]+/gu)];
  const last = tokens[key.split(' ').length - 1];
  return text
    .slice(last.index + last[0].length)
    .replace(/^[\s,.:;!?—–-]+/u, '')
    .trim();
}
// Narrow correction for an observed Czech STT substitution; no fuzzy substring matching.
const commandKey = (text) => {
  const phrase = commandText(text);
  return phrase === 'ukloni se' ? 'uklon se' : phrase;
};
function oneEdit(a, b) {
  if (a === b) return true;
  if (
    Math.abs(a.length - b.length) > 1 ||
    Math.min(a.length, b.length) < 4 ||
    Math.max(a.length, b.length) < 5
  )
    return false;
  let i = 0,
    j = 0,
    edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length >= b.length) i++;
    if (b.length >= a.length) j++;
  }
  return edits + (i < a.length || j < b.length ? 1 : 0) <= 1;
}
function similarCommand(phrase, command) {
  const a = phrase.split(' '),
    b = command.split(' ');
  if (
    a.length !== b.length ||
    a.length > 5 ||
    a.some(
      (word) =>
        word.startsWith('ne') ||
        [
          'proc',
          'jak',
          'kdy',
          'kde',
          'co',
          'jestli',
          'no',
          'not',
          'don',
          'dont',
          'why',
          'how',
          'when',
          'where',
          'what',
          'whether',
        ].includes(word),
    )
  )
    return false;
  let changed = 0;
  for (let i = 0; i < a.length; i++)
    if (a[i] !== b[i]) {
      if (++changed > 1 || !oneEdit(a[i], b[i])) return false;
    }
  return changed === 1;
}
export class AnimationCommands {
  constructor({ items, random = Math.random }) {
    this.items = items;
    this.random = random;
    this.lastId = null;
  }
  matchWithoutCzechPronouns(text) {
    const words = text
      .toLocaleLowerCase('cs')
      .normalize('NFC')
      .match(/[\p{L}\p{N}\p{M}]+/gu);
    if (!words || words.length > 5) return null;
    const remaining = words.filter((word) => word !== 'si' && word !== 'mi');
    if (!remaining.length || remaining.length === words.length) return null;
    const phrase = commandText(remaining.join(' '));
    const matches = this.items().filter((item) =>
      (item.rules?.commands || []).some((command) => commandText(command) === phrase),
    );
    return matches.length === 1 ? matches[0] : null;
  }
  match(text, { allowSimilar = false, peek = false } = {}) {
    const phrase = commandKey(text);
    if (!phrase) return null;
    let matches = this.items().filter((item) =>
      (item.rules?.commands || []).some((command) => commandKey(command) === phrase),
    );
    if (!matches.length && allowSimilar) {
      const candidates = new Map();
      for (const item of this.items())
        for (const command of item.rules?.commands || []) {
          const key = commandKey(command);
          if (!similarCommand(phrase, key)) continue;
          if (!candidates.has(key)) candidates.set(key, new Map());
          candidates.get(key).set(item.id, item);
        }
      // Different commands that sound equally close are ambiguous, even if assigned to one animation.
      if (candidates.size === 1) matches = [...candidates.values().next().value.values()];
    }
    if (peek) return matches[0] || null;
    const others = matches.filter((item) => item.id !== this.lastId),
      pool = others.length ? others : matches;
    if (!pool.length) return null;
    const item = pool[Math.min(pool.length - 1, Math.floor(this.random() * pool.length))];
    this.lastId = item.id;
    return item;
  }
}
