package cz.mika.mobile

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.PI
import kotlin.math.sin

class DanceFeatureAnalyzerTest {
    @Test
    fun silentFramesHaveNoEnergy() {
        val result = DanceFeatureAnalyzer().process(ShortArray(1024), 1024)

        assertEquals(0.0, result.energy, 0.0)
        assertTrue(result.silent)
        assertEquals(0.0, result.confidence, 0.0)
    }

    @Test
    fun toneIsClassifiedIntoItsFrequencyBand() {
        val samples = ShortArray(1024) { index ->
            (sin(2.0 * PI * 100.0 * index / 22050.0) * 12000.0).toInt().toShort()
        }
        val result = DanceFeatureAnalyzer().process(samples, samples.size)

        assertTrue(result.energy > 0.5)
        assertTrue(result.bands.getValue("bass") > result.bands.getValue("treble"))
        assertTrue(!result.silent)
    }
}
