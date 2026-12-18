export class MusicQueue {
  constructor() {
    this.tracks = [];
    this.order = [];
    this.shuffled = null;
  }

  get items() {
    return this.shuffled ?? this.order;
  }

  reset(tracks, compare, current) {
    this.tracks = tracks;
    this.order = [...tracks].sort(compare);
    if (this.shuffled) this.shuffle(true, current);
  }

  snapshot(manualOrder) {
    const included = new Set(this.order);
    return {
      removed: this.tracks.filter((track) => !included.has(track)).map(({ id }) => id),
      order: manualOrder ? this.order.map(({ id }) => id) : null,
      shuffled: this.shuffled?.map(({ id }) => id) ?? null,
    };
  }

  restore({ removed, order, shuffled }) {
    const excluded = new Set(Array.isArray(removed) ? removed : []);
    const available = new Map(
      this.order.filter(({ id }) => !excluded.has(id)).map((track) => [track.id, track]),
    );
    function arrange(ids) {
      const remaining = new Map(available);
      const arranged = [];
      for (const id of ids) {
        if (remaining.has(id)) arranged.push(remaining.get(id));
        remaining.delete(id);
      }
      return [...arranged, ...remaining.values()];
    }
    this.order = Array.isArray(order) ? arrange(order) : [...available.values()];
    if (this.shuffled)
      this.shuffled = arrange(
        Array.isArray(shuffled) ? shuffled : this.shuffled.map(({ id }) => id),
      );
  }

  sort(compare, current) {
    this.order.sort(compare);
    if (this.shuffled) this.shuffle(true, current);
  }

  shuffle(enabled, current, random = Math.random) {
    this.shuffled = enabled ? [...this.order] : null;
    if (!enabled) return;
    const items = this.shuffled;
    for (let index = items.length - 1; index > 0; index--) {
      const other = Math.floor(random() * (index + 1));
      [items[index], items[other]] = [items[other], items[index]];
    }
    const index = items.indexOf(current);
    if (index > 0) items.unshift(...items.splice(index, 1));
  }

  adjacent(track, offset, wrap) {
    const index = this.items.indexOf(track);
    if (index < 0) return offset > 0 ? this.items[0] : undefined;
    const next = index + offset;
    return this.items[next] ?? (wrap ? this.items.at(next < 0 ? -1 : 0) : undefined);
  }

  move(track, offset) {
    const index = this.items.indexOf(track);
    const other = index + offset;
    if (index >= 0 && other >= 0 && other < this.items.length) {
      [this.items[index], this.items[other]] = [this.items[other], this.items[index]];
    }
  }

  remove(track) {
    const replacement = this.adjacent(track, 1) ?? this.adjacent(track, -1);
    this.order = this.order.filter((item) => item !== track);
    if (this.shuffled) this.shuffled = this.shuffled.filter((item) => item !== track);
    return replacement;
  }
}
