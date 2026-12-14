import { PIXY_IMAGE_PLANE_WIDTH } from './camera-state.mjs';

const GRID_STEP = 4;
const MIN_POINTS = 18;
const MIN_REGION_POINTS = 7;
const MIN_REGION_SCORE = 0.78;
const MISSING_OVERLAP_PENALTY = 0.2;
const DEGREES = Math.PI / 180;
const IMMEDIATE_TURN = 10 * DEGREES;
const CONFIRMATION_TOLERANCE = 6 * DEGREES;
const ABSOLUTE_REFERENCE_STEP = 3 * DEGREES;
const RELATIVE_REFERENCE_STEP = 6 * DEGREES;
const ABSOLUTE_SEARCH = { yawLimit: 48, pitchLimit: 21, minScore: 0.74 };
const RELATIVE_SEARCH = { yawLimit: 15, pitchLimit: 12, minScore: 0.84 };

function overlapsPerson(box, x, y) {
  const width = y > box.y + box.height * 0.45 ? 1.05 : 0.7;
  return Math.abs(x - box.x) < box.width * width && y > box.y - box.height * 1.15;
}

function makeReference(frame, box) {
  const { width, height, data, focal } = frame;
  const points = [];
  const regions = [[], [], [], [], [], []];
  for (let y = 2; y < height - 2; y += GRID_STEP) {
    for (let x = 2; x < width - 2; x += GRID_STEP) {
      if (overlapsPerson(box, x, y)) continue;
      const i = y * width + x;
      const contrast =
        Math.abs(data[i + 2] - data[i - 2]) + Math.abs(data[i + 2 * width] - data[i - 2 * width]);
      if (contrast < 18) continue;
      const point = {
        x: (x - width / 2) / focal,
        y: (y - height / 2) / focal,
        luminance: data[i],
      };
      points.push(point);
      regions[Math.floor((x * regions.length) / width)].push(point);
    }
  }
  return { points, regions };
}

function compare(frame, box, points, yawDegrees, pitchDegrees, minPoints = MIN_POINTS) {
  const { width, height, data, focal } = frame;
  const yaw = yawDegrees * DEGREES;
  const pitch = pitchDegrees * DEGREES;
  const sinYaw = Math.sin(yaw);
  const cosYaw = Math.cos(yaw);
  const sinPitch = Math.sin(pitch);
  const cosPitch = Math.cos(pitch);

  let count = 0;
  let sum = 0;
  let sumReference = 0;
  let squared = 0;
  let squaredReference = 0;
  let product = 0;
  for (const point of points) {
    const z = cosYaw - point.x * sinYaw;
    const depth = z * cosPitch - point.y * sinPitch;
    if (depth <= 0) continue;
    const x = ((point.x * cosYaw + sinYaw) / depth) * focal + width / 2;
    const y = ((point.y * cosPitch + z * sinPitch) / depth) * focal + height / 2;
    if (x < 0 || x >= width - 1 || y < 0 || y >= height - 1 || overlapsPerson(box, x, y)) continue;

    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const tx = x - ix;
    const ty = y - iy;
    const index = iy * width + ix;
    const a = data[index] * (1 - tx) + data[index + 1] * tx;
    const b = data[index + width] * (1 - tx) + data[index + width + 1] * tx;
    const value = a * (1 - ty) + b * ty;
    const reference = point.luminance;

    count++;
    sum += value;
    sumReference += reference;
    squared += value * value;
    squaredReference += reference * reference;
    product += value * reference;
  }
  if (count < minPoints || count * 7 < points.length) return -Infinity;

  // Correlation tolerates exposure changes. Penalize the missing area so a good
  // match on a small, repeated detail cannot beat a broader match on the background.
  const variance =
    (squared - (sum * sum) / count) * (squaredReference - (sumReference * sumReference) / count);
  if (variance <= 0) return -Infinity;
  const correlation = (product - (sum * sumReference) / count) / Math.sqrt(variance);
  return correlation - MISSING_OVERLAP_PENALTY * (1 - count / points.length);
}

function agreesAcrossImage(frame, box, regions, { yaw, pitch }) {
  const scores = regions
    .map((points) => compare(frame, box, points, yaw, pitch, MIN_REGION_POINTS))
    .filter(Number.isFinite);
  return scores.length >= 2 && scores.every((score) => score >= MIN_REGION_SCORE);
}

function estimate(frame, box, { points, regions }, { yawLimit, pitchLimit, minScore }) {
  const candidates = [];
  let homeScore = -1;
  for (let pitch = -pitchLimit; pitch <= pitchLimit; pitch += 3) {
    for (let yaw = -yawLimit; yaw <= yawLimit; yaw += 3) {
      const score = compare(frame, box, points, yaw, pitch);
      if (yaw === 0 && pitch === 0) homeScore = score;
      candidates.push({ yaw, pitch, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);

  const peaks = [];
  for (const candidate of candidates) {
    if (
      peaks.some(
        (peak) =>
          Math.abs(peak.yaw - candidate.yaw) < 6 && Math.abs(peak.pitch - candidate.pitch) < 6,
      )
    )
      continue;
    peaks.push(candidate);
    if (peaks.length === 3) break;
  }
  const refined = peaks.map((peak) => {
    let best = peak;
    for (
      let pitch = Math.max(-pitchLimit, peak.pitch - 1.5);
      pitch <= Math.min(pitchLimit, peak.pitch + 1.5);
      pitch += 0.75
    ) {
      for (
        let yaw = Math.max(-yawLimit, peak.yaw - 1.5);
        yaw <= Math.min(yawLimit, peak.yaw + 1.5);
        yaw += 0.75
      ) {
        const score = compare(frame, box, points, yaw, pitch);
        if (score > best.score) best = { yaw, pitch, score };
      }
    }
    return best;
  });
  refined.sort((a, b) => b.score - a.score);
  const [best, ...alternatives] = refined;
  const home = { yaw: 0, pitch: 0 };
  if (
    homeScore >= 0.94 &&
    best.score - homeScore <= 0.02 &&
    agreesAcrossImage(frame, box, regions, home)
  )
    return home;
  if (best.score < minScore) return null;
  // Near the yaw boundary, too much of the reference is outside the visible image.
  if (Math.abs(best.yaw) > yawLimit - 3 || Math.abs(best.pitch) === pitchLimit) return null;
  if (
    alternatives.some(
      (candidate) =>
        best.score - candidate.score < 0.045 &&
        (Math.abs(best.yaw - candidate.yaw) >= 5 || Math.abs(best.pitch - candidate.pitch) >= 5),
    )
  )
    return null;
  if (!agreesAcrossImage(frame, box, regions, best)) return null;
  return { yaw: best.yaw * DEGREES, pitch: best.pitch * DEGREES };
}

function nearby(first, second, limit) {
  return Math.abs(first.yaw - second.yaw) <= limit && Math.abs(first.pitch - second.pitch) <= limit;
}

export class CameraImageMotion {
  origin = null;
  recent = null;
  position = null;
  pending = null;

  reset() {
    this.origin = null;
    this.recent = null;
    this.position = null;
    this.pending = null;
  }

  observe(image, box) {
    const { width, height } = image;
    const grayscale = new Float32Array(width * height);
    for (let i = 0, pixel = 0; i < grayscale.length; i++, pixel += 4) {
      grayscale[i] =
        (image.data[pixel] * 2 + image.data[pixel + 1] * 5 + image.data[pixel + 2]) / 8;
    }
    const frame = { width, height, data: grayscale, focal: width / PIXY_IMAGE_PLANE_WIDTH };
    if (!this.origin) {
      this.origin = makeReference(frame, box);
      if (this.origin.regions.filter((region) => region.length >= MIN_REGION_POINTS).length >= 2)
        this.position = { yaw: 0, pitch: 0 };
      return this.position;
    }

    if (!this.position) return null;
    let position = estimate(frame, box, this.origin, ABSOLUTE_SEARCH);
    let referenceStep = ABSOLUTE_REFERENCE_STEP;
    const abruptTurn =
      position &&
      (position.yaw || position.pitch) &&
      !nearby(position, this.position, IMMEDIATE_TURN);
    if (this.recent && (!position || abruptTurn)) {
      // When the overlap with the calibration is too small, follow a short turn
      // from the latest reliable reference while keeping the original center.
      const change = estimate(frame, box, this.recent, RELATIVE_SEARCH);
      position = change && {
        yaw: this.recent.position.yaw + change.yaw,
        pitch: this.recent.position.pitch + change.pitch,
      };
      referenceStep = RELATIVE_REFERENCE_STEP;
    }
    if (!position) {
      this.pending = null;
      return null;
    }
    if (
      (position.yaw || position.pitch) &&
      !nearby(position, this.position, IMMEDIATE_TURN) &&
      !(this.pending && nearby(position, this.pending, CONFIRMATION_TOLERANCE))
    ) {
      this.pending = position;
      return null;
    }
    this.position = position;
    this.pending = null;
    if (!position.yaw && !position.pitch) this.recent = null;
    else if (!this.recent || !nearby(position, this.recent.position, referenceStep))
      this.recent = { ...makeReference(frame, box), position };
    return position;
  }
}
