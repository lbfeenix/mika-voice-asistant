const EMPTY = { bpm: null, confidence: 'low', candidates: [] };

function foldTempo(bpm) {
  while (bpm < 120 / Math.sqrt(2)) bpm *= 2;
  while (bpm >= 120 * Math.sqrt(2)) bpm /= 2;
  return bpm;
}

function detrend(values, radius) {
  const sums = new Float64Array(values.length + 1);
  values.forEach((value, i) => {
    sums[i + 1] = sums[i] + value;
  });
  return Float64Array.from(values, (value, i) => {
    const left = Math.max(0, i - radius);
    const right = Math.min(values.length, i + radius + 1);
    return value - (sums[right] - sums[left]) / (right - left);
  });
}

// Estimate local rhythmic motion without requiring the choreography to repeat.
export function estimateWindowedMotionTempo(signals, fps = 60) {
  const length = signals[0]?.values.length || 0;
  if (!Number.isFinite(fps) || fps < 20 || length / fps < 12) return EMPTY;
  const stride = Math.max(1, Math.round(fps / 30));
  const rate = fps / stride;
  const size = Math.round(6 * rate);
  const hop = Math.round(3 * rate);
  const window = Float64Array.from(
    { length: size },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)),
  );
  const total = window.reduce((sum, value) => sum + value, 0);
  const frequencies = Array.from({ length: 181 }, (_, i) => 60 + i);
  const waves = frequencies.map((bpm) => ({
    cos: Float64Array.from({ length: size }, (_, i) =>
      Math.cos((((2 * Math.PI * bpm) / 60) * i) / rate),
    ),
    sin: Float64Array.from({ length: size }, (_, i) =>
      Math.sin((((2 * Math.PI * bpm) / 60) * i) / rate),
    ),
  }));
  const votes = [];
  let windowCount = 0;
  for (const [joint, signal] of signals.entries()) {
    const features = [signal.values, ...(signal.axes || [])]
      .filter((values) => values.length === length && values.every(Number.isFinite))
      .map((values) =>
        detrend(
          values.filter((_, i) => i % stride === 0),
          Math.round(rate),
        ),
      );
    for (let start = 0, segment = 0; start + size <= features[0]?.length; start += hop, segment++) {
      windowCount = Math.max(windowCount, segment + 1);
      const spectrum = new Float64Array(frequencies.length);
      for (const values of features) {
        let mean = 0;
        for (let i = 0; i < size; i++) mean += (values[start + i] * window[i]) / total;
        const centered = Float64Array.from(
          window,
          (weight, i) => (values[start + i] - mean) * weight,
        );
        let power = 0;
        for (let i = 0; i < size; i++) power += (values[start + i] - mean) ** 2 * window[i];
        if (power / total < 1e-6) continue;
        for (let f = 0; f < frequencies.length; f++) {
          let x = 0,
            y = 0;
          for (let i = 0; i < size; i++) {
            x += centered[i] * waves[f].cos[i];
            y += centered[i] * waves[f].sin[i];
          }
          spectrum[f] = Math.max(spectrum[f], (2 * (x * x + y * y)) / (total * power));
        }
      }
      const background = spectrum.reduce((sum, value) => sum + value, 0) / spectrum.length;
      const peaks = [];
      for (let f = 1; f < spectrum.length - 1; f++) {
        const power = spectrum[f];
        if (
          power < 0.15 ||
          power < background * 2 ||
          power <= spectrum[f - 1] ||
          power < spectrum[f + 1]
        )
          continue;
        const curve = spectrum[f - 1] - 2 * power + spectrum[f + 1];
        const shift = curve ? (0.5 * (spectrum[f - 1] - spectrum[f + 1])) / curve : 0;
        peaks.push({ bpm: foldTempo(frequencies[f] + shift), power });
      }
      peaks.sort((a, b) => b.power - a.power);
      for (const peak of peaks.slice(0, 2))
        votes.push({
          ...peak,
          joint,
          segment,
          weight: peak.power * (signal.weight || 1),
        });
    }
  }
  const clusters = votes
    .map((candidate) => {
      const selected = new Map();
      for (const vote of votes) {
        const aligned = vote.bpm * 2 ** Math.round(Math.log2(candidate.bpm / vote.bpm));
        if (Math.abs(aligned - candidate.bpm) > Math.max(4, candidate.bpm * 0.035)) continue;
        const key = vote.joint + ':' + vote.segment;
        if (!selected.has(key) || selected.get(key).weight < vote.weight)
          selected.set(key, { ...vote, bpm: aligned });
      }
      const support = [...selected.values()];
      const segments = new Set(support.map((vote) => vote.segment));
      const joints = new Set(support.map((vote) => vote.joint));
      const span = Math.max(...segments) - Math.min(...segments);
      if (
        segments.size < 3 ||
        joints.size < 2 ||
        span < 2 ||
        support.length < 4 ||
        support.length < windowCount * signals.length * 0.15
      )
        return null;
      const score = support.reduce((sum, vote) => sum + vote.weight, 0);
      const leaders = [...joints].map((joint) => {
        const repeated = support.filter((vote) => vote.joint === joint);
        return {
          joint,
          windows: repeated.length,
          power: repeated.reduce((sum, vote) => sum + vote.power, 0) / repeated.length,
        };
      });
      if (
        !leaders.some(
          (leader) =>
            leader.windows >= Math.max(3, Math.ceil(windowCount * 0.45)) && leader.power >= 0.25,
        )
      )
        return null;
      return {
        score,
        bpm: support.reduce((sum, vote) => sum + vote.bpm * vote.weight, 0) / score,
        windows: segments.size,
        joints: joints.size,
        leaders,
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);
  if (!clusters.length) return EMPTY;
  const best = clusters[0];
  const runner = clusters.find((cluster) => {
    const aligned = cluster.bpm * 2 ** Math.round(Math.log2(best.bpm / cluster.bpm));
    return Math.abs(aligned - best.bpm) > best.bpm * 0.12;
  });
  const strength =
    best.score / (windowCount * signals.reduce((sum, signal) => sum + (signal.weight || 1), 0));
  const contrast = runner ? best.score / runner.score : 10;
  if (strength < 0.085 || contrast < 1.2) return EMPTY;
  const bpm = Math.round(foldTempo(best.bpm));
  return {
    bpm,
    confidence: 'low',
    candidates: [bpm, bpm / 2, bpm * 2].filter((value) => value >= 30 && value <= 300),
    method: 'windowed',
    support: { windows: best.windows, joints: best.joints, strength, contrast },
  };
}
