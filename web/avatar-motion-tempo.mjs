import { estimateWindowedMotionTempo } from './avatar-motion-windows.mjs';

// Motion periodicity suggests a tempo; it cannot identify the music's metrical level.
function estimatePeriodicity(signals, fps = 60, checkStability = true) {
  const empty = { bpm: null, confidence: 'low', candidates: [] };
  const length = signals[0]?.values.length || 0;
  if (!Number.isFinite(fps) || fps < 20 || length / fps < 3) return empty;
  const active = [];
  for (const { values, weight = 1 } of signals) {
    if (values.length !== length || !values.every(Number.isFinite)) return empty;
    const mean = values.reduce((sum, value) => sum + value, 0) / length;
    const centered = Float64Array.from(values, (value) => value - mean);
    const power = centered.reduce((sum, value) => sum + value * value, 0) / length;
    if (power > 1e-6 && power > mean * mean * 0.003) active.push({ values: centered, weight });
  }
  if (!active.length) return empty;
  if (checkStability && length / fps >= 8) {
    const middle = Math.floor(length / 2);
    const halves = [
      [0, middle],
      [middle, length],
    ].map(([start, end]) =>
      estimatePeriodicity(
        signals.map(({ values, weight }) => ({
          values: values.slice(start, end),
          weight,
        })),
        fps,
        false,
      ),
    );
    if (halves.some((half) => half.bpm === null)) return empty;
    const ratio = Math.log2(halves[0].bpm / halves[1].bpm);
    if (Math.abs(ratio - Math.round(ratio)) > 0.045) return empty;
  }
  const correlation = (values, lag, start, end) => {
    let dot = 0,
      left = 0,
      right = 0;
    for (let i = start + lag; i < end; i++) {
      dot += values[i] * values[i - lag];
      left += values[i] ** 2;
      right += values[i - lag] ** 2;
    }
    return dot / Math.max(1e-12, Math.sqrt(left * right));
  };
  const minLag = Math.floor((60 * fps) / 300);
  const maxLag = Math.min(Math.ceil((60 * fps) / 30), Math.floor(length / 3));
  const scores = new Float64Array(maxLag + 2);
  const weights = active.reduce((sum, signal) => sum + signal.weight, 0);
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    for (const { values, weight } of active) {
      const whole = correlation(values, lag, 0, length);
      const middle = Math.floor(length / 2);
      const consistent = Math.min(
        correlation(values, lag, 0, middle),
        correlation(values, lag, middle, length),
      );
      scores[lag] += (weight * Math.max(0, Math.min(whole, consistent))) / weights;
    }
  }
  const peaks = [];
  for (let lag = minLag; lag <= maxLag; lag++) {
    const score = scores[lag];
    if (score < 0.35 || score <= scores[lag - 1] || score < scores[lag + 1]) continue;
    const curve = scores[lag - 1] - 2 * score + scores[lag + 1];
    const shift = curve
      ? Math.max(-0.5, Math.min(0.5, (0.5 * (scores[lag - 1] - scores[lag + 1])) / curve))
      : 0;
    const bpm = (60 * fps) / (lag + shift);
    if (bpm >= 30 && bpm <= 300)
      peaks.push({ bpm, score, rank: score - 0.035 * Math.abs(Math.log2(bpm / 120)) });
  }
  peaks.sort((a, b) => b.rank - a.rank);
  if (!peaks.length) return empty;
  const maximum = Math.max(...peaks.map((peak) => peak.score));
  const fundamental = peaks
    .filter((peak) => peak.score >= maximum - 0.025)
    .sort((a, b) => b.bpm - a.bpm)[0];
  const best = peaks.find((peak) => {
    const ratio = Math.log2(peak.bpm / fundamental.bpm);
    return Math.abs(ratio - Math.round(ratio)) < 0.045;
  });
  const round = (bpm) => Math.round(bpm * 10) / 10;
  const candidates = [best.bpm, best.bpm / 2, best.bpm * 2]
    .map(round)
    .filter((bpm) => bpm >= 30 && bpm <= 300)
    .filter((bpm, index, all) => all.findIndex((other) => Math.abs(other - bpm) < 2) === index);
  return {
    bpm: round(best.bpm),
    method: 'periodic',
    confidence:
      best.score >= 0.85 && length / fps >= 8 ? 'high' : best.score >= 0.6 ? 'moderate' : 'low',
    candidates,
  };
}

function estimateStops(signals, fps) {
  const length = signals[0]?.values.length || 0;
  const radius = Math.max(2, Math.round(fps * 0.1));
  const middle = length / fps / 2;
  const channels = signals.map(({ values }) => {
    const mean = values.reduce((sum, value) => sum + value, 0) / length;
    const events = [];
    for (let i = radius; i < length - radius; i++) {
      if (values[i] > values[i - 1] || values[i] >= values[i + 1]) continue;
      const prominence = (values[i - radius] + values[i + radius]) / 2 - values[i];
      if (prominence < Math.max(0.01, mean * 0.08)) continue;
      const event = { time: i / fps, weight: Math.min(2, prominence / Math.max(0.01, mean)) };
      const previous = events.at(-1);
      if (previous && event.time - previous.time < 0.16) {
        if (previous.weight >= event.weight) continue;
        events.pop();
      }
      events.push(event);
    }
    return {
      events,
      first: events.filter((event) => event.time < middle),
      last: events.filter((event) => event.time >= middle),
    };
  });
  const evidence = (events, bpm) => {
    let x = 0,
      y = 0,
      squared = 0;
    for (const event of events) {
      const angle = ((2 * Math.PI * bpm) / 60) * event.time;
      x += event.weight * Math.cos(angle);
      y += event.weight * Math.sin(angle);
      squared += event.weight ** 2;
    }
    return squared > 0 ? (x * x + y * y) / squared : 0;
  };
  let best = null;
  for (let bpm = 30; bpm <= 300; bpm += 0.25) {
    const supported = channels
      .map(({ events, first, last }) => ({
        whole: evidence(events, bpm),
        first: evidence(first, bpm),
        last: evidence(last, bpm),
      }))
      .filter((score) => score.whole >= 20 && score.first >= 8 && score.last >= 8);
    if (supported.length < 3) continue;
    const score = supported.reduce((sum, item) => sum + item.whole, 0);
    if (!best || score > best.score) best = { bpm, score };
  }
  if (!best) return { bpm: null, confidence: 'low', candidates: [] };
  const bpm = Math.round(best.bpm * 10) / 10;
  return {
    bpm,
    confidence: 'low',
    method: 'stops',
    candidates: [bpm, bpm / 2, bpm * 2]
      .map((value) => Math.round(value * 10) / 10)
      .filter((value) => value >= 30 && value <= 300),
  };
}

export function estimateMotionTempo(signals, fps = 60) {
  const periodic = estimatePeriodicity(signals, fps);
  if (periodic.bpm !== null) return periodic;
  const length = signals[0]?.values.length || 0;
  if (signals.some(({ values }) => values.length !== length || !values.every(Number.isFinite)))
    return periodic;
  const windowed = estimateWindowedMotionTempo(signals, fps);
  if (windowed.bpm !== null || !Number.isFinite(fps) || fps < 20 || length / fps < 8)
    return windowed;
  return estimateStops(signals, fps);
}
