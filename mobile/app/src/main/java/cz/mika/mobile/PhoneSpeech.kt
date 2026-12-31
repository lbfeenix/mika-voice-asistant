package cz.mika.mobile

import android.app.Activity
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.Toast
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlin.coroutines.resume
import java.util.Locale

class PhoneSpeech(private val activity: Activity, private val avatar: () -> WebView?) {
    val settings = VoiceSettings(activity)
    private val scope = CoroutineScope(Dispatchers.Main)
    private var playback: Job? = null
    private val checking = mutableListOf<(TextToSpeech?) -> Unit>()

    private var pending: String? = null
    private var ready = false
    private var closed = false
    private var engine: TextToSpeech? = null

    private val listener = object : UtteranceProgressListener() {
        private fun animate(value: Boolean) = activity.runOnUiThread {
            if (!closed) avatar()?.evaluateJavascript("window.MikaDance?.speaking($value)", null)
        }

        override fun onStart(id: String) = animate(true)
        override fun onDone(id: String) = animate(false)
        override fun onStop(id: String, interrupted: Boolean) = animate(false)
        @Deprecated("Required by UtteranceProgressListener")
        override fun onError(id: String) {
            animate(false)
            activity.runOnUiThread { if (!closed) unavailable() }
        }
    }

    @JavascriptInterface
    fun reply(text: String) = activity.runOnUiThread {
        if (!closed && settings.output != VoiceOutput.MUTE && text.isNotBlank()) speak(text)
    }

    fun speak(text: String) {
        if (closed) return
        val value = speechText(text)
        if (value.isBlank()) return unavailable()
        stop()
        when (settings.output) {
            VoiceOutput.MUTE -> return
            VoiceOutput.PC -> {
                playback = scope.launch {
                    try {
                        val api = settings.pc("tts")
                        val volume = settings.volume
                        val job = checkNotNull(coroutineContext[Job])
                        withContext(Dispatchers.IO) {
                            for (part in speechParts(value, 1200)) {
                                job.ensureActive()
                                api.synthesize(part) { input, size ->
                                    streamVoice(input, size, volume, job) {
                                        activity.runOnUiThread { if (job.isActive) listener.onStart("pc") }
                                    }
                                }
                            }
                        }
                    } catch (error: Exception) {
                        if (error is kotlinx.coroutines.CancellationException) throw error
                        if (coroutineContext[Job]?.isActive == true) unavailable()
                    } finally {
                        if (playback == coroutineContext[Job]) listener.onDone("pc")
                    }
                }
                return
            }
            else -> if (ready) return play(value)
        }

        pending = value
        initialize()
    }

    suspend fun engineForSettings(): TextToSpeech? {
        if (ready) return engine
        return kotlinx.coroutines.withTimeoutOrNull(4000) {
            suspendCancellableCoroutine { result ->
                checking.add { if (result.isActive) result.resume(it) }
                initialize()
            }
        }
    }

    private fun initialize() {
        if (engine != null) return
        engine = TextToSpeech(activity) { result ->
            activity.runOnUiThread {
                if (closed) return@runOnUiThread
                val reply = pending
                pending = null
                if (result == TextToSpeech.SUCCESS) {
                    ready = true
                    engine?.setOnUtteranceProgressListener(listener)
                    if (reply != null) play(reply)
                } else {
                    engine?.shutdown()
                    engine = null
                    if (reply != null) unavailable()
                }
                checking.forEach { it(engine) }
                checking.clear()
            }
        }
    }

    private fun play(value: String) {
        val tts = checkNotNull(engine)
        tts.stop()
        when (settings.output) {
            VoiceOutput.OFFLINE -> {
                val voice = installedVoice(tts, settings.language) ?: return unavailable()
                if (tts.setVoice(voice) != TextToSpeech.SUCCESS || tts.voice != voice) {
                    return unavailable()
                }
            }
            VoiceOutput.PHONE -> {
                if (tts.setLanguage(Locale.forLanguageTag(settings.language)) < 0) {
                    return unavailable()
                }
            }
            else -> return
        }
        tts.setSpeechRate(settings.speed)
        val options = android.os.Bundle().apply {
            putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, settings.volume)
        }
        for ((index, part) in speechParts(value, 3500).withIndex()) {
            val result = tts.speak(part, TextToSpeech.QUEUE_ADD, options, index.toString())
            if (result == TextToSpeech.ERROR) {
                tts.stop()
                return unavailable()
            }
        }
    }

    private fun unavailable() {
        val message = if (settings.output == VoiceOutput.PC) R.string.pc_voice_failed else
            R.string.tts_unavailable
        Toast.makeText(activity, message, Toast.LENGTH_LONG).show()
    }

    fun stop() {
        pending = null
        playback?.cancel()
        playback = null
        listener.onDone("stop")
        if (ready) engine?.stop()
    }

    fun shutdown() {
        closed = true
        stop()
        scope.cancel()
        checking.clear()
        engine?.shutdown()
    }
}
