package cz.mika.mobile

import java.time.ZonedDateTime
import org.junit.Assert.assertEquals
import org.junit.Test

class ChatClockTest {
    @Test
    fun keepsTheDeviceZoneAndItsSeasonalOffsetWithoutLocation() {
        val winter = clientClock(ZonedDateTime.parse("2027-01-01T00:10:00+01:00[Europe/Prague]"))
        assertEquals("2026-12-31T23:10:00Z", winter.getString("utc"))
        assertEquals("Europe/Prague", winter.getString("timezone"))
        assertEquals(60, winter.getInt("offset_minutes"))
        val summer = clientClock(ZonedDateTime.parse("2027-07-01T00:10:00+02:00[Europe/Prague]"))
        assertEquals(120, summer.getInt("offset_minutes"))
    }

    @Test
    fun fixedOffsetsUseMinutesWithoutAnInvalidZoneName() {
        val clock = clientClock(ZonedDateTime.parse("2026-12-31T22:15:00-03:30"))
        assertEquals("", clock.getString("timezone"))
        assertEquals(-210, clock.getInt("offset_minutes"))
    }
}
