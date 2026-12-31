package cz.mika.mobile

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DanceCommandTest {
    @Test
    fun acceptsOnlyConfiguredWholeCommandsWithAnOptionalAddress() {
        val commands = listOf("dance", "start a solo")
        assertTrue(matchesDanceCommand("Mika, dance!", "Mika", commands))
        assertTrue(matchesDanceCommand("START A SOLO.", "Mika", commands))
        assertFalse(matchesDanceCommand("Tell me about dance", "Mika", commands))
        assertFalse(matchesDanceCommand("Mika, dance!", "Mika", emptyList()))
        assertFalse(matchesDanceCommand("Mika, dance!", "Other", commands))
        assertFalse(matchesDanceCommand("Mika", "Mika", listOf("")))
    }
}
