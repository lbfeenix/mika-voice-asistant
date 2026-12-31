package cz.mika.mobile

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.os.Build
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.Voice
import android.widget.RadioButton
import android.widget.RadioGroup
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import java.util.Locale
import kotlin.coroutines.resume

enum class VoiceOutput(val label: Int) {
    PHONE(R.string.android_system),
    OFFLINE(R.string.android_offline),
    PC(R.string.mika_pc),
    MUTE(R.string.voice_off);

    companion object {
        fun fromPreference(name: String?, input: Boolean = false): VoiceOutput {
            if (name == null && !input) return PHONE
            return entries.firstOrNull { it.name == name } ?: MUTE
        }
    }
}

fun languageMatches(tag: String, language: String): Boolean {
    val locale = Locale.forLanguageTag(tag.replace('_', '-'))
    return locale.language == Locale.forLanguageTag(language).language && locale.language.isNotBlank()
}

fun speechIntent(language: String) = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
    .apply {
        if (language != "auto") putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
    }

fun installedVoice(tts: TextToSpeech, language: String): Voice? =
    tts.voices.orEmpty().filter {
        languageMatches(it.locale.toLanguageTag(), language) && !it.isNetworkConnectionRequired &&
            TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in it.features.orEmpty()
    }.maxByOrNull { it.quality }

private suspend fun Activity.offlineRecognition(language: String): String? {
    if (Build.VERSION.SDK_INT < 33 || language == "auto" ||
        !SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) return null
    val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this)
    try {
        return withTimeoutOrNull(4000) {
            suspendCancellableCoroutine { result ->
                recognizer.checkRecognitionSupport(speechIntent(language), mainExecutor,
                    object : RecognitionSupportCallback {
                        override fun onSupportResult(support: RecognitionSupport) {
                            result.resume(support.installedOnDeviceLanguages.firstOrNull {
                                languageMatches(it, language)
                            })
                        }

                        override fun onError(error: Int) = result.resume(null)
                    })
            }
        }
    } finally {
        recognizer.destroy()
    }
}

class VoiceSettings(private val activity: Activity) {
    private val preferences = activity.getSharedPreferences("speech", Activity.MODE_PRIVATE)
    private var values = Vault.read(activity, "snapshot").optJSONObject("voice") ?: JSONObject()

    val language get() = values.optString("language", Locale.getDefault().language)
    val recognition get() = values.optString("recognitionLanguage", language)
    val speed get() = values.optDouble("speed", 1.0).toFloat().coerceIn(0.5f, 1.5f)
    val volume get() = values.optInt("volume", 100).coerceIn(0, 100) / 100f
    val input get() = mode("stt")
    val output get() = mode("tts")

    fun mode(kind: String): VoiceOutput {
        val key = if (kind == "tts") "output" else "input"
        return VoiceOutput.fromPreference(preferences.getString(key, null), key == "input")
    }

    fun sync(snapshot: JSONObject) {
        values = snapshot.optJSONObject("voice") ?: JSONObject()
    }

    private suspend fun connect(): MobileApi = withContext(Dispatchers.IO) {
        val profile = Vault.read(activity, "profile")
        check(profile.has("token"))
        val api = MobileApi(profile)
        val current = api.call("voice")
        withContext(Dispatchers.Main) { values = current }
        api
    }

    suspend fun pc(kind: String): MobileApi {
        val api = connect()
        val service = values.getJSONObject(kind)
        check(mode(kind) == VoiceOutput.PC && service.getBoolean("enabled"))
        return api
    }

    suspend fun installedInputLanguage(): String? = try {
        activity.offlineRecognition(recognition)
    } catch (error: kotlinx.coroutines.CancellationException) {
        throw error
    } catch (error: RuntimeException) {
        android.util.Log.w("MikaSpeech", "Cannot verify installed language.", error)
        null
    }

    suspend fun choose(kind: String, style: Int, tts: TextToSpeech?, changed: () -> Unit) {
        val connected = try {
            connect()
            true
        } catch (error: Exception) {
            if (error is kotlinx.coroutines.CancellationException) throw error
            false
        }
        val input = kind == "stt"
        val selected = mode(kind)
        val service = values.optJSONObject(kind)
        val online = service?.optBoolean("cloud") == true
        val available = connected && service?.optBoolean("enabled") == true
        val system = if (input) {
            speechIntent(recognition).resolveActivity(activity.packageManager) != null
        } else {
            tts != null && tts.isLanguageAvailable(Locale.forLanguageTag(language)) >= 0
        }
        val offline = if (input) installedInputLanguage() != null else
            tts != null && installedVoice(tts, language) != null
        val options = RadioGroup(activity)
        val title = if (input) R.string.stt else R.string.tts
        val lang = if (input) recognition else language
        val display = if (lang == "auto") activity.getString(R.string.auto_language) else
            Locale.forLanguageTag(lang).displayLanguage
        val dialog = AlertDialog.Builder(activity, style)
            .setTitle(activity.getString(title) + " · " + display)
            .setView(options)
            .setNegativeButton(android.R.string.cancel, null)
            .create()
        for (choice in VoiceOutput.entries) {
            val enabled = when (choice) {
                VoiceOutput.PHONE -> system
                VoiceOutput.OFFLINE -> offline
                VoiceOutput.PC -> available
                VoiceOutput.MUTE -> true
            }
            val note = when {
                choice == VoiceOutput.PC && !connected -> R.string.offline
                choice == VoiceOutput.PC && !available -> R.string.pc_unavailable
                choice == VoiceOutput.PC && online -> R.string.cloud_service
                choice == VoiceOutput.PC -> R.string.local_service
                choice == VoiceOutput.OFFLINE && input && Build.VERSION.SDK_INT < 33 -> R.string.stt_api
                choice == VoiceOutput.OFFLINE && input && lang == "auto" -> R.string.fixed_language
                !enabled -> R.string.missing_language
                choice == VoiceOutput.PHONE -> R.string.network_possible
                else -> null
            }
            val label = when {
                choice != VoiceOutput.PC -> choice.label
                input -> R.string.pc_input
                else -> R.string.pc_output
            }
            options.addView(RadioButton(activity).apply {
                text = listOfNotNull(activity.getString(label), note?.let { activity.getString(it) })
                    .joinToString("\n")
                isChecked = choice == selected
                isEnabled = enabled
                setOnClickListener {
                    preferences.edit().putString(if (input) "input" else "output", choice.name)
                        .apply()
                    dialog.dismiss()
                    changed()
                }
            })
        }
        if (!activity.isFinishing && !activity.isDestroyed) dialog.show()
    }
}
