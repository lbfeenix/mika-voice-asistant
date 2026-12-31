package cz.mika.mobile

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

class AppearanceTest {
    private val palettes = JSONObject().apply {
        put("dark-green", JSONObject())
        put("light-blue", JSONObject())
        put("dark-turquoise", JSONObject())
    }

    private fun snapshot(mode: String, color: String) = JSONObject().put(
        "appearance", JSONObject().put("mode", mode).put("color", color)
    )

    @Test
    fun phoneOverrideSurvivesSyncAndCanReturnToDesktop() {
        val choice = Appearance(palettes, null, null)
        assertEquals("dark-green", choice.key)
        choice.sync(snapshot("light", "blue"))
        assertEquals("light-blue", choice.key)
        choice.local = "dark-green"
        choice.sync(snapshot("dark", "turquoise"))
        assertEquals("dark-green", choice.key)
        val offline = Appearance(palettes, choice.desktop, choice.local)
        assertEquals("dark-green", offline.key)
        offline.local = null
        assertEquals("dark-turquoise", offline.key)
        offline.sync(JSONObject())
        offline.sync(snapshot("light", "unknown"))
        assertEquals("dark-turquoise", offline.key)
    }
}
