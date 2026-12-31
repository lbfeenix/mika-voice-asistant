package cz.mika.mobile

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import java.io.DataInputStream
import java.io.InputStream
import java.io.OutputStream
import java.nio.ByteOrder

private const val SAMPLE_RATE = 16000
private const val PCM = AudioFormat.ENCODING_PCM_16BIT

class MicrophoneStream {
    @Volatile private var finished = false

    fun finish() {
        finished = true
    }

    @SuppressLint("MissingPermission")
    fun record(activity: Activity, output: OutputStream, job: Job, started: () -> Unit) {
        job.ensureActive()
        check(!finished)
        check(activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED)
        val minimum = AudioRecord.getMinBufferSize(SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, PCM)
        check(minimum > 0 && ByteOrder.nativeOrder() == ByteOrder.LITTLE_ENDIAN)
        val mic = AudioRecord(
            MediaRecorder.AudioSource.VOICE_RECOGNITION,
            SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            PCM,
            maxOf(minimum, 16384),
        )
        try {
            mic.startRecording()
            check(mic.recordingState == AudioRecord.RECORDSTATE_RECORDING)
            started()
            val buffer = ByteArray(4096)
            var remaining = SAMPLE_RATE * 2 * 65
            while (!finished && remaining > 0) {
                job.ensureActive()
                val count = mic.read(buffer, 0, minOf(buffer.size, remaining))
                check(count > 0)
                job.ensureActive()
                output.write(buffer, 0, count)
                remaining -= count
            }
        } finally {
            mic.release()
        }
    }
}

fun streamVoice(input: InputStream, size: Long, volume: Float, job: Job, started: () -> Unit) {
    // The PC prefixes mono PCM16 samples with a big-endian sample rate.
    val rate = DataInputStream(input).readInt()
    require(rate in 8000..96000 && size in 6..104857600 && size % 2 == 0L)
    val minimum = AudioTrack.getMinBufferSize(rate, AudioFormat.CHANNEL_OUT_MONO, PCM)
    check(minimum > 0)
    val track = AudioTrack.Builder()
        .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
        .setAudioFormat(AudioFormat.Builder().setEncoding(PCM).setSampleRate(rate)
            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
        .setBufferSizeInBytes(maxOf(minimum, rate / 2))
        .build()
    try {
        job.ensureActive()
        track.setVolume(volume.coerceIn(0f, 1f))
        val buffer = ByteArray(8192)
        val source = DataInputStream(input)
        var remaining = size - 4
        while (remaining > 0) {
            job.ensureActive()
            val count = minOf(remaining, buffer.size.toLong()).toInt()
            source.readFully(buffer, 0, count)
            job.ensureActive()
            if (remaining == size - 4) {
                track.play()
                started()
            }
            var offset = 0
            while (offset < count) {
                job.ensureActive()
                val written = track.write(buffer, offset, count - offset)
                check(written > 0)
                offset += written
            }
            remaining -= count
        }
        // A short reply can be shorter than the hardware start threshold.
        val frames = (size - 4) / 2
        if (frames < track.bufferSizeInFrames) {
            val padding = ByteArray((track.bufferSizeInFrames - frames.toInt()) * 2)
            track.write(padding, 0, padding.size, AudioTrack.WRITE_NON_BLOCKING)
        }
        val deadline = android.os.SystemClock.elapsedRealtime() +
            track.bufferSizeInFrames * 1000L / rate + 3000L
        while (track.playbackHeadPosition.toLong() < frames) {
            job.ensureActive()
            check(android.os.SystemClock.elapsedRealtime() < deadline)
            Thread.sleep(20)
        }
    } finally {
        try {
            if (track.state == AudioTrack.STATE_INITIALIZED) {
                track.pause()
                track.flush()
            }
        } finally {
            track.release()
        }
    }
}
