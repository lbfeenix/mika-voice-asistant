package cz.mika.mobile

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Binder
import android.os.Build
import android.os.IBinder

/** Keeps user-approved playback capture in the required media-projection foreground service. */
class DanceCaptureService : Service() {
    private val binder = LocalBinder()
    private var audio: DanceAudio? = null
    private var projection: MediaProjection? = null
    private var onFeatures: ((DanceFeatures) -> Unit)? = null
    private var onError: ((String) -> Unit)? = null

    inner class LocalBinder : Binder() {
        fun service() = this@DanceCaptureService
    }

    override fun onCreate() {
        super.onCreate()
        ensureNotificationChannel()
        startForeground(NOTIFICATION_ID, notification())
    }

    override fun onBind(intent: Intent?): IBinder = binder

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_NOT_STICKY

    internal fun setListener(
        features: (DanceFeatures) -> Unit,
        error: (String) -> Unit,
    ) {
        onFeatures = features
        onError = error
    }

    fun startCapture(resultCode: Int, resultData: Intent) {
        stopCapture()
        val manager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        projection = try {
            manager.getMediaProjection(resultCode, resultData)
        } catch (error: RuntimeException) {
            onError?.invoke(error.message ?: "Android nepovolil zachycení zvuku.")
            return
        }
        val activeProjection = projection ?: return
        audio = DanceAudio(this).also { capture ->
            capture.startPlaybackCapture(activeProjection, { features ->
                onFeatures?.invoke(features)
            }, { message ->
                onError?.invoke(message)
            })
        }
    }

    fun stopCapture() {
        audio?.stop()
        audio = null
        projection?.stop()
        projection = null
    }

    override fun onDestroy() {
        stopCapture()
        onFeatures = null
        onError = null
        super.onDestroy()
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT < 26) return
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, "Tanec", NotificationManager.IMPORTANCE_LOW),
        )
    }

    @Suppress("DEPRECATION")
    private fun notification(): Notification {
        val builder = if (Build.VERSION.SDK_INT >= 26) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            Notification.Builder(this)
        }
        return builder
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle("Mika analyzuje přehrávání")
            .setContentText("Analýza zvuku pro tanec běží pouze během otevřené obrazovky.")
            .setOngoing(true)
            .build()
    }

    private companion object {
        const val CHANNEL_ID = "mika-dance-audio"
        const val NOTIFICATION_ID = 2407
    }
}
