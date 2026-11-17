export function sortLibraryItems(
  items,
  locale = 'en',
  name = (item) => item.name,
  system = (item) => item.system || item.builtin,
) {
  const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
  return [...items].sort(
    (a, b) =>
      Number(!!system(b)) - Number(!!system(a)) ||
      collator.compare(name(a), name(b)) ||
      collator.compare(a.id, b.id),
  );
}
