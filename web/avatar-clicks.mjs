export const CLICK_AREAS = [
  ['any', 'Anywhere on avatar'],
  ['outside', 'Outside avatar'],
  ['head', 'Head (including hair and face)'],
  ['hair', 'Hair'],
  ['face', 'Face'],
  ['torso', 'Torso (including buttocks)'],
  ['chest', 'Chest'],
  ['abdomen', 'Abdomen'],
  ['back', 'Back'],
  ['buttocks', 'Buttocks'],
  ['tail', 'Tail'],
  ['leftArm', 'Left arm'],
  ['rightArm', 'Right arm'],
  ['leftLeg', 'Left leg'],
  ['rightLeg', 'Right leg'],
];
export class AnimationClicks {
  constructor({ items, random = Math.random }) {
    this.items = items;
    this.random = random;
    this.lastId = null;
  }
  match(part) {
    if (!part) return null;
    const matches = this.items().filter((item) => {
      const rule = item.rules || {},
        parts = rule.clickParts || [];
      if (!rule.clickEnabled) return false;
      if (['headStroke', 'highFive'].includes(part)) return parts.includes(part);
      if (part === 'outside') return parts.includes('outside');
      return (
        parts.includes('any') ||
        parts.includes(part) ||
        (parts.includes('head') && ['hair', 'face'].includes(part)) ||
        (parts.includes('torso') && ['chest', 'abdomen', 'back', 'buttocks'].includes(part))
      );
    });
    const others = matches.filter((item) => item.id !== this.lastId),
      pool = others.length ? others : matches;
    if (!pool.length) return null;
    const item = pool[Math.min(pool.length - 1, Math.floor(this.random() * pool.length))];
    this.lastId = item.id;
    return item;
  }
}
