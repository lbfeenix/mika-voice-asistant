export function createNameComparator(locale, options) {
  const settings = { numeric: true, ...options, ignorePunctuation: false };
  const compare = new Intl.Collator(locale, settings).compare;
  const comparePrimary = new Intl.Collator(locale, { ...settings, sensitivity: 'base' }).compare;
  const parts = new Map();

  function split(name) {
    if (!parts.has(name)) {
      const tokens =
        String(name)
          .normalize('NFC')
          .match(/\p{L}[\p{L}\p{M}]*|\p{Nd}+|./gsu) ?? [];
      parts.set(
        name,
        tokens.map((text) => ({
          text,
          rank: /^\p{L}/u.test(text) ? 2 : /^\p{Nd}/u.test(text) ? 1 : 0,
        })),
      );
    }
    return parts.get(name);
  }

  return (a, b) => {
    const left = split(a);
    const right = split(b);
    for (let index = 0; index < Math.min(left.length, right.length); index++) {
      const first = left[index];
      const second = right[index];
      const order =
        first.rank - second.rank ||
        (first.rank
          ? comparePrimary(first.text, second.text)
          : first.text.codePointAt(0) - second.text.codePointAt(0));
      if (order) return order;
    }
    return left.length - right.length || compare(a, b);
  };
}

if (typeof window !== 'undefined') window.HlasNameOrder ??= createNameComparator;

export function sortLibraryItems(
  items,
  locale = 'en',
  name = (item) => item.name,
  system = (item) => item.system || item.builtin,
) {
  const compare = createNameComparator(locale, { sensitivity: 'base' });
  return [...items].sort(
    (a, b) =>
      Number(!!system(b)) - Number(!!system(a)) || compare(name(a), name(b)) || compare(a.id, b.id),
  );
}
