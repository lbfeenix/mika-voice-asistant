package cz.mika.mobile

import org.junit.Assert.assertFalse
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class HealthAuthorizationTest {
    @Test
    fun sendingRequiresBothReadAccessAndPcConsent() {
        assertTrue(
            isSendPermitted(
                HealthMetric.STEPS,
                setOf(HealthMetric.STEPS),
                setOf(HealthMetric.STEPS),
            ),
        )
        assertFalse(
            isSendPermitted(
                HealthMetric.STEPS,
                setOf(HealthMetric.STEPS),
                emptySet(),
            ),
        )
        assertFalse(
            isSendPermitted(
                HealthMetric.STEPS,
                emptySet(),
                setOf(HealthMetric.STEPS),
            ),
        )
    }

    @Test
    fun consentForOneMetricDoesNotAuthorizeAnotherMetric() {
        assertFalse(
            isSendPermitted(
                HealthMetric.SLEEP,
                setOf(HealthMetric.STEPS),
                setOf(HealthMetric.STEPS, HealthMetric.SLEEP),
            ),
        )
    }

    @Test
    fun backgroundCollectionRequiresAppAndSystemConsent() {
        assertTrue(isBackgroundReadPermitted(true, true))
        assertFalse(isBackgroundReadPermitted(false, true))
        assertFalse(isBackgroundReadPermitted(true, false))
    }

    @Test
    fun stepGoalProgressIsCappedAndHandlesInvalidGoal() {
        assertEquals(50, stepGoalProgress(5000, 10000))
        assertEquals(100, stepGoalProgress(12000, 10000))
        assertEquals(0, stepGoalProgress(5000, 0))
    }

    @Test
    fun weeklyStatsAverageOnlyAvailableMetricValues() {
        val first = dailySummary(LocalDate.parse("2026-12-28"), 6000, 420)
        val second = dailySummary(LocalDate.parse("2026-12-29"), 10000, 480)

        val stats = summarizeHealthWeek(listOf(first, second))

        assertEquals(8000L, stats.averageSteps)
        assertEquals(450L, stats.averageSleepMinutes)
        assertEquals(0, stats.workoutCount)
        assertEquals(0L, stats.workoutMinutes)
    }

    @Test
    fun weeklyComparisonReportsDifferenceWhenBothWeeksHaveData() {
        assertEquals(
            "Spánek: 480 min; minulý týden 420 min (+60 min)",
            weeklyComparisonText("Spánek", 480, 420, "min"),
        )
    }

    private fun dailySummary(date: LocalDate, steps: Long, sleepMinutes: Long) = HealthDailySummary(
        date = date,
        steps = HealthMetricValue(steps, "test", null),
        distanceMeters = HealthMetricValue(null, null, null),
        sleepMinutes = HealthMetricValue(sleepMinutes, "test", null),
        sleepWakeTime = null,
        workouts = HealthMetricValue(emptyList(), "test", null),
    )
}
