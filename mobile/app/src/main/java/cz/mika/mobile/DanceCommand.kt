package cz.mika.mobile

import java.text.Normalizer
import java.util.Locale
import org.json.JSONObject

private val accents = Regex("\\p{M}+")
private val separators = Regex("[^\\p{L}\\p{N}]+")

private fun commandKey(text: String): String {
    val normalized = Normalizer.normalize(text.lowercase(Locale.ROOT), Normalizer.Form.NFD)
    return normalized.replace(accents, "").replace(separators, " ").trim()
}

fun animationCommand(snapshot: JSONObject, input: String): Int? {
    val commands = snapshot.optJSONObject("avatar")?.optJSONArray("commands") ?: return null
    val address = snapshot.optJSONObject("danceCommand")?.optString("address").orEmpty()
    return (0 until commands.length()).firstOrNull { index ->
        val reaction = commands.getJSONObject(index)
        val phrases = reaction.getJSONArray("phrases")
        matchesDanceCommand(input, address, List(phrases.length()) { phrases.getString(it) })
    }
}

fun matchesDanceCommand(command: String, address: String, phrases: List<String>): Boolean {
    val input = commandKey(command)
    if (input.isEmpty()) return false
    val name = commandKey(address)
    val plain = if (name.isBlank()) input else input.removePrefix("$name ")
    return phrases.any {
        val phrase = commandKey(it)
        phrase.isNotBlank() && (input == phrase || plain == phrase)
    }
}
