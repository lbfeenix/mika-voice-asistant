const EDGES = new Set(['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']);
const BORDER = 8;

function chromeHit(point, bounds) {
  const x = point.x - bounds.x;
  const y = point.y - bounds.y;
  return (
    x >= 0 &&
    y >= 0 &&
    x < bounds.width &&
    y < bounds.height &&
    (y < 44 || x < BORDER || x >= bounds.width - BORDER || y >= bounds.height - BORDER)
  );
}

function resizeBounds(bounds, edge, dx, dy, area) {
  if (!EDGES.has(edge)) throw Error('Invalid resize edge.');
  const minWidth = Math.min(360, area.width);
  const minHeight = Math.min(240, area.height);
  let left = bounds.x;
  let right = bounds.x + bounds.width;
  let top = bounds.y;
  let bottom = bounds.y + bounds.height;
  if (edge.includes('w')) left = Math.max(area.x, Math.min(left + dx, right - minWidth));
  if (edge.includes('e'))
    right = Math.min(area.x + area.width, Math.max(right + dx, left + minWidth));
  if (edge.includes('n')) top = Math.max(area.y, Math.min(top + dy, bottom - minHeight));
  if (edge.includes('s'))
    bottom = Math.min(area.y + area.height, Math.max(bottom + dy, top + minHeight));
  return {
    x: Math.round(left),
    y: Math.round(top),
    width: Math.round(right - left),
    height: Math.round(bottom - top),
  };
}

module.exports = { EDGES, chromeHit, resizeBounds };
