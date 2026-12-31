package cz.mika.mobile

import android.app.Activity
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.graphics.drawable.StateListDrawable
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.WindowCompat
import org.json.JSONObject
import kotlin.math.roundToInt

fun Context.dp(value: Int) = (value * resources.displayMetrics.density).roundToInt()

internal class Appearance(private val palettes: JSONObject, desktop: String?, local: String?) {
    var desktop = desktop?.takeIf(palettes::has) ?: "dark-green"
        private set
    var local = local?.takeIf(palettes::has)
        set(value) {
            require(value == null || palettes.has(value))
            field = value
        }
    val key get() = local ?: desktop

    fun sync(snapshot: JSONObject) {
        val appearance = snapshot.optJSONObject("appearance") ?: return
        val next = appearance.optString("mode") + "-" + appearance.optString("color")
        if (palettes.has(next)) desktop = next
    }
}

class MikaTheme(private val context: Context) {
    private val preferences = context.getSharedPreferences("appearance", Context.MODE_PRIVATE)
    private val palettes = context.assets.open("themes.json").bufferedReader().use {
        JSONObject(it.readText())
    }

    private val appearance = Appearance(
        palettes,
        preferences.getString("desktop", null),
        preferences.getString("local", null),
    )

    fun sync(snapshot: JSONObject) {
        val previous = appearance.desktop
        appearance.sync(snapshot)
        if (previous != appearance.desktop) {
            preferences.edit().putString("desktop", appearance.desktop).apply()
        }
    }

    val followsDesktop get() = appearance.local == null
    val key get() = appearance.key
    val mode get() = key.substringBefore('-')
    val variant get() = key.substringAfter('-')

    fun choose(key: String?) {
        appearance.local = key
        preferences.edit().putString("local", key).apply()
    }

    fun color(name: String, palette: String = key): Int {
        val hex = palettes.getJSONObject(palette).getString(name)
        return Color.parseColor(hex)
    }

    fun window(activity: Activity) {
        val window = activity.window
        window.setBackgroundDrawable(android.graphics.drawable.ColorDrawable(color("bg")))
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = mode == "light"
            isAppearanceLightNavigationBars = mode == "light"
        }
    }

    fun box(fill: String, border: String, radius: Int = 10) = GradientDrawable().apply {
        setColor(color(fill))
        setStroke(context.dp(1), color(border))
        cornerRadius = context.dp(radius).toFloat()
    }

    fun panel(view: View) {
        view.background = box("card", "line", 30)
        view.clipToOutline = true
    }

    private fun textColors(normal: String) = ColorStateList(
        arrayOf(intArrayOf(-android.R.attr.state_enabled), intArrayOf()),
        intArrayOf(color("disabled-text"), color(normal)),
    )

    fun button(view: Button, primary: Boolean = false, selected: Boolean = false) = with(view) {
        val fill = when {
            primary -> "accent"
            selected -> "user-bg"
            else -> "card"
        }
        val border = when {
            primary -> "accent"
            selected -> "accent"
            else -> "button-border"
        }
        isAllCaps = false
        isSelected = selected
        textSize = 14f
        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        minHeight = context.dp(48)
        minWidth = 0
        elevation = 0f
        stateListAnimator = null
        backgroundTintList = null
        setTextColor(textColors(if (primary) "accent-ink" else if (selected) "accent" else "text"))
        background = StateListDrawable().apply {
            addState(intArrayOf(-android.R.attr.state_enabled), box("disabled-bg", "disabled-border"))
            addState(intArrayOf(), RippleDrawable(
                ColorStateList.valueOf(color("text") and 0x22ffffff),
                box(fill, border),
                null,
            ))
        }
        setPadding(context.dp(14), context.dp(10), context.dp(14), context.dp(10))
    }

    fun field(view: EditText) = with(view) {
        textSize = 14f
        setTextColor(color("text"))
        setHintTextColor(color("muted"))
        backgroundTintList = null
        background = StateListDrawable().apply {
            addState(intArrayOf(android.R.attr.state_focused), box("surface", "accent"))
            addState(intArrayOf(), box("surface", "field-border"))
        }
        setPadding(context.dp(12), context.dp(12), context.dp(12), context.dp(12))
    }

    fun style(view: View) {
        when (view) {
            is WebView -> view.evaluateJavascript("window.MikaDance?.theme('$mode','$variant')", null)
            is CheckBox -> {
                view.setTextColor(textColors("text"))
                view.buttonTintList = textColors("accent")
            }
            is Button -> button(view)
            is EditText -> field(view)
            is TextView -> {
                view.setTextColor(color("text"))
                view.textSize = 14f
                view.setLineSpacing(0f, 1.15f)
            }
            is ViewGroup -> for (i in 0 until view.childCount) style(view.getChildAt(i))
        }
    }
}

fun LinearLayout.spaceChildren(gap: Int = 10) {
    val size = context.dp(gap)
    dividerDrawable = GradientDrawable().apply {
        setColor(Color.TRANSPARENT)
        setSize(size, size)
    }
    showDividers = LinearLayout.SHOW_DIVIDER_MIDDLE
}
