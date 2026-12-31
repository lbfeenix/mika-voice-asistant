package cz.mika.mobile

import android.text.SpannableStringBuilder
import androidx.core.text.bold

private val strong = Regex("""(\*\*|__)([^\n]+?)\1""")

fun chatText(value: String): CharSequence {
    if (!strong.containsMatchIn(value)) return value
    val result = SpannableStringBuilder()
    var start = 0
    for (match in strong.findAll(value)) {
        result.append(value, start, match.range.first)
        result.bold { append(match.groupValues[2].trim()) }
        start = match.range.last + 1
    }
    return result.append(value, start, value.length)
}

private val fencedCode = Regex("""(?ms)^[ \t]*(```|~~~)[^\n]*\n.*?^(?:\1)[ \t]*$""")
private val link = Regex("""!?\[([^]\n]*)]\((?:[^()\n]|\([^()\n]*\))*\)""")
private val prefixes = Regex("""(?m)^[ \t]*(?:#{1,6}\s+|>\s+|[-*+]\s+)""")
private val divider = Regex("""(?m)^[ \t]*[-|: ]{3,}$""")
private val formatting = Regex("""\*{2,}|~~|`+|(?<!\w)_{1,2}|_{1,2}(?!\w)|(?<!\s)\*|\*(?!\s)""")

fun speechText(value: String): String = value
    .replace(fencedCode, " ")
    .replace(link) { it.groupValues[1] }
    .replace(divider, " ")
    .replace(prefixes, "")
    .replace(Regex("""(\d)\s*\*(?=\s*[+−-]?\d)"""), "$1 × ")
    .replace(formatting, "")
    .replace('|', ' ')
    .replace(Regex("""\s+"""), " ")
    .trim()

// Prefer complete sentences and keep UTF-16 surrogate pairs together.
fun speechParts(text: String, limit: Int): Sequence<String> = sequence {
    require(limit >= 2)
    var start = 0
    while (text.length - start > limit) {
        var end = start + limit
        val minimum = start + limit / 2
        val space = text.lastIndexOf(' ', end)
        if (space >= minimum) {
            end = space
            for (position in space downTo minimum) {
                if (text[position] == ' ' && text[position - 1] in ".!?") {
                    end = position
                    break
                }
            }
        } else if (text[end].isLowSurrogate()) {
            end--
        }
        yield(text.substring(start, end))
        start = if (text[end] == ' ') end + 1 else end
    }
    if (start < text.length) yield(text.substring(start))
}
