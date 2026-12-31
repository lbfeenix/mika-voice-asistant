package cz.mika.mobile

import android.Manifest
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioPlaybackCaptureConfiguration
import android.media.AudioRecord
import android.media.MediaRecorder
import android.media.audiofx.Visualizer
import android.media.projection.MediaProjection
import android.os.Build
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.cos
import kotlin.math.PI
import kotlin.math.sqrt

/** Local audio sources used only while the dance screen is visible. */
internal class DanceAudio(private val context: Context) {
    private val active = AtomicBoolean(false)
    private var recorder: AudioRecord? = null
    private var visualizer: Visualizer? = null
    private var worker: Thread? = null
    private val analyzer = DanceFeatureAnalyzer()

    fun startMicrophone(onFeatures: (DanceFeatures) -> Unit, onError: (String) -> Unit) {
        try {
            start(createMicrophoneRecorder(), onFeatures, onError)
        } catch (error: RuntimeException) {
            stop()
            onError(error.message ?: "Microphone access was denied.")
        }
    }

    fun startPlaybackCapture(
        projection: MediaProjection,
        onFeatures: (DanceFeatures) -> Unit,
        onError: (String) -> Unit,
    ) {
        if (Build.VERSION.SDK_INT < 29) {
            onError("Playback capture requires Android 10 or later.")
            return
        }
        val config = AudioPlaybackCaptureConfiguration.Builder(projection)
            .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
            .addMatchingUsage(AudioAttributes.USAGE_GAME)
            .build()
        val format = audioFormat()
        val bufferSize = AudioRecord.getMinBufferSize(
            SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
        ).coerceAtLeast(SAMPLE_RATE / 4)
        val capture = try {
            AudioRecord.Builder()
                .setAudioFormat(format)
                .setBufferSizeInBytes(bufferSize)
                .setAudioPlaybackCaptureConfig(config)
                .build()
        } catch (error: SecurityException) {
            onError(error.message ?: "Audio capture permission was revoked.")
            return
        } catch (error: IllegalStateException) {
            onError(error.message ?: "Android could not initialize audio capture.")
            return
        }
        start(capture, onFeatures, onError)
    }

    @Suppress("DEPRECATION")
    fun startVisualizer(
        onFeatures: (DanceFeatures) -> Unit,
        onError: (String) -> Unit,
        session: Int = 0,
    ) {
        checkPermission()
        stop()
        val effect = try {
            Visualizer(session)
        } catch (error: RuntimeException) {
            onError(error.message ?: "Android denied access to the system audio Visualizer.")
            return
        }
        try {
            val size = Visualizer.getCaptureSizeRange().let { (minimum, maximum) ->
                1024.coerceIn(minimum, maximum)
            }
            effect.captureSize = size
            effect.setDataCaptureListener(object : Visualizer.OnDataCaptureListener {
                override fun onWaveFormDataCapture(
                    visualizer: Visualizer,
                    waveform: ByteArray,
                    samplingRate: Int,
                ) {
                    val samples = ShortArray(waveform.size) { index ->
                        (((waveform[index].toInt() and 0xff) - 128) * 256).toShort()
                    }
                    onFeatures(analyzer.process(samples, samples.size))
                }

                override fun onFftDataCapture(
                    visualizer: Visualizer,
                    fft: ByteArray,
                    samplingRate: Int,
                ) = Unit
            }, Visualizer.getMaxCaptureRate() / 2, true, false)
            effect.enabled = true
            visualizer = effect
        } catch (error: RuntimeException) {
            effect.release()
            onError(error.message ?: "Android denied access to the system audio Visualizer.")
        }
    }

    fun stop() {
        active.set(false)
        visualizer?.let { effect ->
            runCatching { effect.enabled = false }
            effect.release()
        }
        visualizer = null
        runCatching { recorder?.stop() }
        worker?.join(500)
        recorder?.release()
        recorder = null
        worker = null
        analyzer.reset()
    }

    private fun createMicrophoneRecorder(): AudioRecord {
        val format = audioFormat()
        val bufferSize = AudioRecord.getMinBufferSize(
            SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
        ).coerceAtLeast(SAMPLE_RATE / 4)
        if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) !=
            android.content.pm.PackageManager.PERMISSION_GRANTED) {
            throw SecurityException("Microphone permission was revoked.")
        }
        return AudioRecord.Builder()
            .setAudioSource(MediaRecorder.AudioSource.VOICE_RECOGNITION)
            .setAudioFormat(format)
            .setBufferSizeInBytes(bufferSize)
            .build()
    }

    private fun audioFormat() = AudioFormat.Builder()
        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
        .setSampleRate(SAMPLE_RATE)
        .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
        .build()

    private fun checkPermission() {
        check(context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) ==
            android.content.pm.PackageManager.PERMISSION_GRANTED) {
            "Microphone permission is required."
        }
    }

    private fun start(
        audioRecord: AudioRecord,
        onFeatures: (DanceFeatures) -> Unit,
        onError: (String) -> Unit,
    ) {
        stop()
        if (audioRecord.state != AudioRecord.STATE_INITIALIZED) {
            audioRecord.release()
            onError("The selected audio source could not be initialized.")
            return
        }
        recorder = audioRecord
        active.set(true)
        try {
            audioRecord.startRecording()
        } catch (error: SecurityException) {
            stop()
            onError(error.message ?: "Android denied access to the selected audio source.")
            return
        }
        worker = Thread({
            val samples = ShortArray(FRAME_SIZE)
            while (active.get()) {
                val count = audioRecord.read(samples, 0, samples.size)
                if (count > 0) onFeatures(analyzer.process(samples, count))
                else if (count < 0) {
                    active.set(false)
                    onError("Audio capture stopped with code $count.")
                }
            }
        }, "MikaDanceAudio").apply { isDaemon = true; start() }
    }

    private companion object {
        const val SAMPLE_RATE = 22050
        const val FRAME_SIZE = 1024
    }
}

internal data class DanceFeatures(
    val energy: Double,
    val bands: Map<String, Double>,
    val bpm: Double?,
    val confidence: Double,
    val phase: Double?,
    val onset: Boolean,
    val bassOnset: Boolean,
    val midOnset: Boolean,
    val onsetStrength: Double,
    val silent: Boolean,
)

/** Lightweight, dependency-free amplitude/onset estimator; tempo is intentionally conservative. */
internal class DanceFeatureAnalyzer {
    private var previousEnergy = 0.0
    private var lastOnsetMs = 0L
    private val intervals = ArrayDeque<Long>()

    fun reset() {
        previousEnergy = 0.0
        lastOnsetMs = 0L
        intervals.clear()
    }

    fun process(samples: ShortArray, count: Int): DanceFeatures {
        if (count <= 0) return emptyFeatures()
        var squareSum = 0.0
        for (index in 0 until count) {
            val value = samples[index] / 32768.0
            squareSum += value * value
        }
        val energy = (sqrt(squareSum / count) * 4.0).coerceIn(0.0, 1.0)
        val flux = (energy - previousEnergy).coerceAtLeast(0.0)
        previousEnergy = previousEnergy * 0.72 + energy * 0.28
        val now = System.currentTimeMillis()
        val onset = flux > 0.025 && energy > 0.025 && now - lastOnsetMs > 180
        if (onset) {
            if (lastOnsetMs > 0) {
                val interval = now - lastOnsetMs
                if (interval in 250L..1500L) {
                    intervals.addLast(interval)
                    while (intervals.size > 8) intervals.removeFirst()
                }
            }
            lastOnsetMs = now
        }
        val bpm = if (intervals.size >= 3) 60000.0 / intervals.average() else null
        val confidence = if (bpm == null) 0.0 else (intervals.size / 8.0).coerceIn(0.0, 1.0)
        val phase = bpm?.let { ((now - lastOnsetMs) * it / 60000.0) % 1.0 }
        val bass = bandEnergy(samples, count, intArrayOf(60, 120, 240))
        val mid = bandEnergy(samples, count, intArrayOf(500, 1000, 2000))
        val treble = bandEnergy(samples, count, intArrayOf(4000, 8000))
        return DanceFeatures(
            energy = energy,
            bands = mapOf("bass" to bass, "mid" to mid, "treble" to treble),
            bpm = bpm,
            confidence = confidence,
            phase = phase,
            onset = onset,
            bassOnset = onset && bass >= treble,
            midOnset = onset && treble > bass,
            onsetStrength = flux.coerceIn(0.0, 1.0),
            silent = energy < 0.012,
        )
    }

    private fun emptyFeatures() = DanceFeatures(0.0, mapOf("bass" to 0.0, "mid" to 0.0,
        "treble" to 0.0), null, 0.0, null, false, false, false, 0.0, true)

    private fun bandEnergy(samples: ShortArray, count: Int, frequencies: IntArray): Double {
        val power = frequencies.sumOf { frequency ->
            val coefficient = 2.0 * cos(2.0 * PI * frequency / SAMPLE_RATE)
            var previous = 0.0
            var previous2 = 0.0
            for (index in 0 until count) {
                val value = samples[index] / 32768.0 + coefficient * previous - previous2
                previous2 = previous
                previous = value
            }
            previous2 * previous2 + previous * previous - coefficient * previous * previous2
        }
        return (sqrt(power.coerceAtLeast(0.0) / count) * 2.5).coerceIn(0.0, 1.0)
    }

    private companion object {
        const val SAMPLE_RATE = 22050
    }
}
