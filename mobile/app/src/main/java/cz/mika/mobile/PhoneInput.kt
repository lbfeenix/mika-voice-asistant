package cz.mika.mobile

import android.app.Activity
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.SpeechRecognizer
import android.widget.Toast
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class PhoneInput(
    private val activity: Activity,
    private val scope: CoroutineScope,
    private val settings: VoiceSettings,
    private val completed: (String) -> Unit,
    private val changed: () -> Unit,
) {
    private var recognizer: SpeechRecognizer? = null
    private var recording: MicrophoneStream? = null
    private var task: Job? = null
    var title = R.string.voice
        private set

    private fun show(label: Int) {
        title = label
        changed()
    }

    private fun unavailable() {
        val message = if (settings.input == VoiceOutput.PC) R.string.pc_voice_failed else
            R.string.stt_unavailable
        Toast.makeText(activity, message, Toast.LENGTH_LONG).show()
    }

    fun cancel() {
        task?.cancel()
        task = null
        recording?.finish()
        recording = null
        recognizer?.destroy()
        recognizer = null
        show(R.string.voice)
    }

    fun start() {
        if (recording != null) {
            recording?.finish()
            recording = null
            show(R.string.transcribing)
            return
        }
        if (recognizer != null) {
            recognizer?.stopListening()
            show(R.string.transcribing)
            return
        }
        if (task?.isActive == true) return
        show(R.string.connecting_voice)
        task = scope.launch {
            try {
                when (settings.input) {
                    VoiceOutput.OFFLINE -> {
                        if (Build.VERSION.SDK_INT < 33) return@launch unavailable()
                        val language = settings.installedInputLanguage() ?: return@launch unavailable()
                        ensureActive()
                        val local = SpeechRecognizer.createOnDeviceSpeechRecognizer(activity)
                        recognizer = local
                        local.setRecognitionListener(listener)
                        local.startListening(speechIntent(language))
                        show(R.string.finish_input)
                    }
                    VoiceOutput.PC -> {
                        val api = settings.pc("stt")
                        val source = MicrophoneStream()
                        val job = checkNotNull(coroutineContext[Job])
                        val result = withContext(Dispatchers.IO) {
                            api.transcribe { stream ->
                                source.record(activity, stream, job) {
                                    activity.runOnUiThread {
                                        if (job.isActive) {
                                            recording = source
                                            show(R.string.finish_input)
                                        }
                                    }
                                }
                                activity.runOnUiThread {
                                    if (job.isActive) {
                                        recording = null
                                        show(R.string.transcribing)
                                    }
                                }
                            }
                        }
                        if (result.isNotBlank()) completed(result) else unavailable()
                    }
                    else -> unavailable()
                }
            } catch (error: Exception) {
                if (error is CancellationException) throw error
                if (coroutineContext[Job]?.isActive == true) {
                    recognizer?.destroy()
                    recognizer = null
                    unavailable()
                }
            } finally {
                if (coroutineContext[Job]?.isActive == true && recognizer == null) {
                    recording = null
                    show(R.string.voice)
                }
            }
        }
    }

    private val listener = object : RecognitionListener {
        override fun onReadyForSpeech(params: Bundle?) {}
        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(rms: Float) {}
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onPartialResults(results: Bundle?) {}
        override fun onEvent(type: Int, params: Bundle?) {}
        override fun onEndOfSpeech() = show(R.string.transcribing)
        override fun onError(error: Int) {
            cancel()
            unavailable()
        }

        override fun onResults(results: Bundle?) {
            val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
            cancel()
            if (text.isNullOrBlank()) unavailable() else completed(text)
        }
    }
}
