package cz.mika.mobile

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class AvatarTest {
    @Test
    fun streamsWholeSentencesAndDoesNotSplitSurrogatePairs() {
        assertEquals(listOf("One sentence.", "Two words."),
            speechParts("One sentence. Two words.", 18).toList())
        val emoji = String(Character.toChars(0x1F44B))
        assertEquals(listOf("abc", emoji + "d"), speechParts("abc" + emoji + "d", 4).toList())
    }

    @Test
    fun offlineSupportRequiresTheSelectedLanguage() {
        assertEquals(true, languageMatches("cs-CZ", "cs"))
        assertEquals(true, languageMatches("en_US", "en"))
        assertEquals(false, languageMatches("cs-CZ", "en"))
        assertEquals(false, languageMatches("en", "auto"))
        assertEquals(false, languageMatches("", "cs"))
    }

    @Test
    fun defaultsToPhoneAndRestoresExplicitVoiceChoices() {
        assertEquals(VoiceOutput.PHONE, VoiceOutput.fromPreference(null))
        assertEquals(VoiceOutput.MUTE, VoiceOutput.fromPreference(null, input = true))
        assertEquals(VoiceOutput.MUTE, VoiceOutput.fromPreference("unknown"))
        assertEquals(VoiceOutput.MUTE, VoiceOutput.fromPreference("unknown", input = true))
        for (choice in VoiceOutput.entries) {
            assertEquals(choice, VoiceOutput.fromPreference(choice.name))
        }
    }

    @Test
    fun cleansMarkdownBeforeSplittingSpeech() {
        assertEquals("aaa", speechText("** aaa **"))
        assertEquals("Heading Read this link.", speechText("## Heading\n- **Read** [this link](https://example.org)."))
        assertEquals("2 × 3", speechText("2 * 3"))
        assertEquals("x".repeat(4000), speechText("**" + "x".repeat(4000) + "**"))
    }

    @Test
    fun matchesOnlyConfiguredAnimationCommands() {
        val snapshot = JSONObject("""
            {
              "danceCommand": {"address":"Mika"},
              "avatar":{"commands":[{"phrases":["wave your left hand"],"animations":["left"]}]}
            }
        """.trimIndent())
        val reaction = animationCommand(snapshot, "Mika, wave your left hand!")
        assertEquals(0, reaction)
        assertNull(animationCommand(snapshot, "How do you wave your left hand?"))
        assertNull(animationCommand(JSONObject(), "wave your left hand"))
    }
}
