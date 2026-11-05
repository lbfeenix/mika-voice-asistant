"""Conservative confidence gate for unattended microphone submissions.

These are heuristics, not calibrated speech probabilities. Keep raw segments
for diagnostics and leave the manual transcription benchmark unfiltered.
"""
import math
import re

# no-speech / log-probability limits for a single word, then longer text,
# followed by the repetition limit. Scores are model heuristics, not calibrated
# probabilities. "normal" preserves the original unattended-send thresholds.
QUALITY_LEVELS = {
    'relaxed': (.50, -.85, .75, -1.20, 2.6),
    'normal': (.35, -.65, .60, -1.00, 2.4),
    'strict': (.22, -.50, .50, -.85, 2.2),
    'very-strict': (.12, -.35, .35, -.70, 2.0),
}

def transcription_quality(segments, level='strict'):
    if level not in QUALITY_LEVELS:
        raise ValueError('Neplatná přísnost kontroly přepisu.')
    word_silence, word_logprob, silence, logprob, repetition = QUALITY_LEVELS[level]
    parts = []
    for segment in segments:
        if not segment.text.strip():
            continue
        parts.append({'start': round(segment.start, 2), 'end': round(segment.end, 2),
                      'text': segment.text.strip(), 'avg_logprob': float(segment.avg_logprob),
                      'no_speech_prob': float(segment.no_speech_prob),
                      'compression_ratio': float(segment.compression_ratio)})
    single_word = len(re.findall(r'\w+', ' '.join(p['text'] for p in parts))) == 1
    for part in parts:
        metrics = [part['avg_logprob'], part['no_speech_prob'], part['compression_ratio']]
        if not all(math.isfinite(value) for value in metrics):
            return parts, 'invalid_confidence'
        # Whisper normally combines no-speech and log-probability thresholds.
        # For unattended sends reject either weak signal independently.
        if part['no_speech_prob'] > (word_silence if single_word else silence):
            return parts, 'likely_non_speech'
        if part['avg_logprob'] < (word_logprob if single_word else logprob):
            return parts, 'low_confidence'
        if part['compression_ratio'] > repetition:
            return parts, 'repetitive_text'
    return parts, None
