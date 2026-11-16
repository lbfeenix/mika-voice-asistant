"""Verify experimental level matching preserves peaks without hard clipping."""

import unittest
import numpy as np
from scripts.convert_vocal_reactions import match_template_level


class VocalAudioProcessingTests(unittest.TestCase):
    def test_over_range_transients_keep_their_relative_shape(self):
        raw = np.array([0.2, 2.0, -3.0, 0.1])
        output, details = match_template_level(raw, np.array([0.1, -0.1]))
        np.testing.assert_allclose(output / details["gain"], raw, rtol=1e-6)
        self.assertAlmostEqual(float(np.sqrt(np.mean(output.astype(float) ** 2))), 0.1, places=6)
        self.assertLess(float(np.max(np.abs(output))), 0.99)

    def test_peak_safety_takes_precedence_over_target_rms(self):
        raw = np.zeros(1000)
        raw[0] = 4
        output, details = match_template_level(raw, np.ones(1000) * 0.5)
        self.assertTrue(details["peakLimitedByGain"])
        self.assertLessEqual(float(np.max(np.abs(output))), 0.990001)
        self.assertEqual(np.count_nonzero(output), 1)

    def test_invalid_or_silent_input_is_rejected(self):
        for raw, source in [([], [1]), ([0], [1]), ([1], [0]), ([np.nan], [1])]:
            with self.subTest(raw=raw, source=source), self.assertRaises(ValueError):
                match_template_level(raw, source)


if __name__ == "__main__":
    unittest.main()
