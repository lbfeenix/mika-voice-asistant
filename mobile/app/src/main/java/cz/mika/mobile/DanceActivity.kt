package cz.mika.mobile

import androidx.webkit.WebViewAssetLoader
import android.app.Activity
import android.media.MediaPlayer
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import android.content.Context
import android.content.Intent
import android.content.ComponentName
import android.content.ServiceConnection
import android.content.pm.ActivityInfo
import android.media.projection.MediaProjectionManager
import android.os.Bundle
import android.os.IBinder
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.view.ViewGroup
import android.Manifest
import android.content.pm.PackageManager
import org.json.JSONObject

/** Offline avatar screen with explicit playback-capture and microphone source choices. */
class DanceActivity : Activity() {
    private val design by lazy { MikaTheme(this) }
    private lateinit var webView: WebView
    private val speech by lazy { PhoneSpeech(this) { webView } }
    private lateinit var status: TextView
    private lateinit var audio: DanceAudio
    private var player: MediaPlayer? = null
    private var sceneJob: Job? = null
    private var pcJob: Job? = null
    private var autoPC = true
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    private var playbackService: DanceCaptureService? = null
    private var playbackBound = false
    private var pendingProjection: Pair<Int, Intent>? = null
    private val playbackConnection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {
            playbackService = (binder as? DanceCaptureService.LocalBinder)?.service()
            playbackService?.setListener(::sendFeatures, ::showError)
            startPendingPlaybackCapture()
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            playbackService = null
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestedOrientation = if (intent.getBooleanExtra(EXTRA_PORTRAIT, false)) {
            ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        } else {
            ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        }
        audio = DanceAudio(this)
        buildScreen()
    }

    override fun onPause() {
        val resumePC = autoPC
        sceneJob?.cancel()
        stopSources()
        autoPC = resumePC
        if (::webView.isInitialized) {
            webView.evaluateJavascript("window.MikaDance?.setVisible(false)", null)
            webView.onPause()
        }
        stopPlaybackService()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        if (intent.getBooleanExtra(EXTRA_SOLO_DANCE, false)) autoPC = false
        if (::webView.isInitialized) {
            webView.onResume()
            webView.evaluateJavascript("window.MikaDance?.setVisible(true)", null)
            webView.evaluateJavascript("window.MikaDance?.refresh()", null)
            var version = Vault.read(this, "snapshot").optJSONObject("avatar")?.optString("version")
            sceneJob = scope.watchScene(this) { current ->
                speech.settings.sync(current)
                val updated = current.getJSONObject("avatar").getString("version")
                if (version == updated) return@watchScene
                version = updated
                webView.evaluateJavascript("window.MikaDance?.refresh()", null)
                if (autoPC && current.pcMusicEnabled()) followDesktop()
            }
            if (autoPC && Vault.read(this, "snapshot").pcMusicEnabled()) followDesktop()
        }
    }

    override fun onStop() {
        stopPlaybackService()
        super.onStop()
    }

    override fun onDestroy() {
        audio.stop()
        stopPlaybackService()
        webView.removeJavascriptInterface(BRIDGE_NAME)
        scope.cancel()
        speech.shutdown()
        webView.destroy()
        super.onDestroy()
    }

    private fun buildScreen() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            design.window(this@DanceActivity)
            setBackgroundColor(design.color("bg"))
        }
        root.setOnApplyWindowInsetsListener { view, insets ->
            val bars = androidx.core.view.WindowInsetsCompat.toWindowInsetsCompat(insets, view)
                .getInsets(androidx.core.view.WindowInsetsCompat.Type.systemBars())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        status = TextView(this).apply {
            text = "Tanec je připravený. Vyberte zdroj zvuku."
            setTextColor(design.color("muted"))
            textSize = 12f
            setPadding(dp(16), dp(10), dp(16), dp(10))
        }
        webView = createAvatarView(
            this,
            false,
            design,
            speech,
            configure = { addJavascriptInterface(DanceBridge(), BRIDGE_NAME) },
            onLoaded = {
                if (intent.getBooleanExtra(EXTRA_SOLO_DANCE, false)) startSoloDance()
            },
        )
        val controls = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            spaceChildren()
            setPadding(dp(12), dp(10), dp(12), dp(10))
        }
        controls.addView(button(getString(R.string.solo_dance)) { startSoloDance() }, buttonParams())
        controls.addView(button("Zastavit") { stopCapture("Tanec je pozastavený.") }, buttonParams())
        controls.addView(button("Přehrávání") { requestPlaybackCapture() }, buttonParams())
        controls.addView(button("MP3") { pickMusic() }, buttonParams())
        controls.addView(button("PC") { usePC() }, buttonParams())
        controls.addView(button("Visualizer") { requestVisualizer() }, buttonParams())
        controls.addView(button("Mikrofon") { requestMicrophone() }, buttonParams())
        root.addView(status, LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
        ))
        root.addView(webView, LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            0,
            1f,
        ))
        val toolbar = android.widget.HorizontalScrollView(this).apply {
            isFillViewport = true
            addView(controls)
        }
        root.addView(toolbar, LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
        ))
        setContentView(root)
    }

    private fun button(label: String, action: () -> Unit) = Button(this).apply {
        text = label
        design.button(this, primary = label == getString(R.string.solo_dance))
        setOnClickListener { action() }
    }

    private fun buttonParams() = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, 1f
    )

    private fun pickMusic() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQUEST_FILE_ACCESS)
            return
        }
        startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "audio/*"
        }, REQUEST_FILE)
    }

    private fun play(uri: android.net.Uri) {
        stopSources()
        val media = MediaPlayer()
        player = media
        media.setOnErrorListener { _, _, _ ->
            stopCapture(getString(R.string.unsupported))
            true
        }
        media.setOnCompletionListener { stopCapture(getString(R.string.stop)) }
        media.setOnPreparedListener {
            if (player === it) {
                audio.startVisualizer(::sendFeatures, ::showError, it.audioSessionId)
                it.start()
            }
        }
        try {
            media.setDataSource(this, uri)
            media.prepareAsync()
            showStatus("Analyzuji zvolený zvukový soubor.")
        } catch (error: Exception) {
            stopCapture(error.message ?: getString(R.string.unsupported))
        }
    }

    private fun followDesktop() {
        if (pcJob?.isActive == true) return
        pcJob = scope.followPC(this, webView, ::showStatus)
    }

    private fun usePC() {
        stopSources()
        autoPC = true
        followDesktop()
    }

    private fun stopSources() {
        autoPC = false
        pcJob?.cancel()
        pcJob = null
        audio.stop()
        player?.release()
        player = null
        stopPlaybackService()
        webView.evaluateJavascript("window.MikaDance?.setSoloDance(false)", null)
    }

    private fun startSoloDance() {
        stopSources()
        webView.evaluateJavascript("window.MikaDance?.setSoloDance(true)", null)
        showStatus(getString(R.string.solo_active))
    }

    private fun requestMicrophone() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQUEST_MICROPHONE)
            return
        }
        stopSources()
        audio.startMicrophone(::sendFeatures, ::showError)
        showStatus("Poslouchám okolní zvuk přes mikrofon.")
    }

    private fun requestVisualizer() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQUEST_VISUALIZER)
            return
        }
        stopSources()
        audio.startVisualizer(::sendFeatures, ::showError)
        showStatus("Zkouším systémový Visualizer. Dostupnost závisí na Androidu a přehrávači.")
    }

    private fun requestPlaybackCapture() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQUEST_PLAYBACK_PERMISSION)
            return
        }
        launchPlaybackCaptureConsent()
    }

    private fun launchPlaybackCaptureConsent() {
        val manager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        startActivityForResult(manager.createScreenCaptureIntent(), REQUEST_PLAYBACK_CAPTURE)
    }

    @Deprecated("Android requires this activity result for MediaProjection consent.")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQUEST_FILE) {
            if (resultCode == RESULT_OK) data?.data?.let(::play)
            return
        }
        if (requestCode != REQUEST_PLAYBACK_CAPTURE) return
        if (resultCode != RESULT_OK || data == null) {
            stopPlaybackService()
            showStatus("Přístup k přehrávání nebyl povolen.")
            return
        }
        stopSources()
        ensurePlaybackService()
        pendingProjection = resultCode to data
        startPendingPlaybackCapture()
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_FILE_ACCESS) {
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) pickMusic()
            else showStatus(getString(R.string.unavailable))
            return
        }
        if (requestCode != REQUEST_MICROPHONE &&
            requestCode != REQUEST_VISUALIZER &&
            requestCode != REQUEST_PLAYBACK_PERMISSION
        ) return
        if (grantResults.firstOrNull() != PackageManager.PERMISSION_GRANTED) {
            showStatus("Přístup ke zvuku nebyl povolen.")
        } else if (requestCode == REQUEST_PLAYBACK_PERMISSION) {
            launchPlaybackCaptureConsent()
        } else if (requestCode == REQUEST_VISUALIZER) {
            requestVisualizer()
        } else {
            requestMicrophone()
        }
    }

    private fun stopCapture(message: String) {
        stopSources()
        pendingProjection = null
        showStatus(message)
    }

    private fun stopPlaybackService() {
        playbackService?.stopCapture()
        playbackService = null
        if (playbackBound) unbindService(playbackConnection)
        playbackBound = false
        stopService(Intent(this, DanceCaptureService::class.java))
    }

    private fun startPendingPlaybackCapture() {
        val request = pendingProjection ?: return
        val service = playbackService ?: return
        pendingProjection = null
        service.startCapture(request.first, request.second)
        showStatus("Analyzuji dostupné přehrávání. Některé aplikace přenos zvuku blokují.")
    }

    private fun ensurePlaybackService() {
        if (playbackBound) return
        val serviceIntent = Intent(this, DanceCaptureService::class.java)
        startForegroundService(serviceIntent)
        playbackBound = bindService(serviceIntent, playbackConnection, Context.BIND_AUTO_CREATE)
    }

    private fun sendFeatures(features: DanceFeatures) {
        val json = JSONObject().apply {
            put("energy", features.energy)
            put("bands", JSONObject(features.bands))
            put("bpm", features.bpm ?: JSONObject.NULL)
            put("confidence", features.confidence)
            put("phase", features.phase ?: JSONObject.NULL)
            put("onset", features.onset)
            put("bassOnset", features.bassOnset)
            put("midOnset", features.midOnset)
            put("onsetStrength", features.onsetStrength)
            put("silent", features.silent)
        }
        runOnUiThread {
            webView.evaluateJavascript("window.MikaDance?.onFeatures($json)", null)
        }
    }

    private fun showError(message: String) = runOnUiThread { showStatus(message) }

    private fun showStatus(message: String) {
        status.text = message
        webView.evaluateJavascript("window.MikaDance?.onStatus(${JSONObject.quote(message)})", null)
    }

    private inner class DanceBridge {
        @JavascriptInterface
        fun stop() = runOnUiThread { stopCapture("Tanec je pozastavený.") }
    }

    companion object {
        private const val BRIDGE_NAME = "MikaNativeDance"
        private const val REQUEST_FILE = 510
        private const val REQUEST_FILE_ACCESS = 511
        private const val REQUEST_MICROPHONE = 501
        private const val REQUEST_PLAYBACK_CAPTURE = 502
        private const val REQUEST_VISUALIZER = 503
        private const val REQUEST_PLAYBACK_PERMISSION = 504
        private const val EXTRA_PORTRAIT = "portrait"
        private const val EXTRA_SOLO_DANCE = "soloDance"

        fun intent(context: Context, portrait: Boolean = false, soloDance: Boolean = false) =
            Intent(context, DanceActivity::class.java)
                .putExtra(EXTRA_PORTRAIT, portrait)
                .putExtra(EXTRA_SOLO_DANCE, soloDance)
    }
}


private const val ASSET_ORIGIN = "https://appassets.androidplatform.net/assets/"

fun createAvatarView(
    context: Context,
    portrait: Boolean,
    design: MikaTheme,
    speech: PhoneSpeech,
    configure: WebView.() -> Unit = {},
    onLoaded: () -> Unit = {},
) = WebView(context).apply {
    setOnTouchListener { view, event ->
        if (event.actionMasked == android.view.MotionEvent.ACTION_DOWN) {
            view.parent?.requestDisallowInterceptTouchEvent(true)
        }
        false
    }
    settings.javaScriptEnabled = true
    settings.domStorageEnabled = false
    settings.allowFileAccess = false
    settings.allowContentAccess = false
    val loader = WebViewAssetLoader.Builder()
        .addPathHandler("/assets/scene/") { name ->
            if (name == "settings.json") {
                val avatar = Vault.read(context, "snapshot").optJSONObject("avatar") ?: JSONObject()
                android.webkit.WebResourceResponse("application/json", "utf-8",
                    avatar.toString().byteInputStream())
            } else {
                val file = avatarFile(context, name)
                android.webkit.WebResourceResponse("model/gltf-binary", null, file?.inputStream())
            }
        }
        .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context))
        .build()
    webViewClient = object : WebViewClient() {
        override fun shouldInterceptRequest(
            view: WebView,
            request: android.webkit.WebResourceRequest,
        ): android.webkit.WebResourceResponse =
            loader.shouldInterceptRequest(request.url)
                ?: android.webkit.WebResourceResponse("text/plain", "utf-8", null)

        override fun shouldOverrideUrlLoading(
            view: WebView,
            request: android.webkit.WebResourceRequest,
        ): Boolean = !request.url.toString().startsWith(ASSET_ORIGIN)

        override fun onPageFinished(view: WebView, url: String) {
            super.onPageFinished(view, url)
            if (url.startsWith(ASSET_ORIGIN)) onLoaded()
        }
    }
    webChromeClient = WebChromeClient()
    addJavascriptInterface(speech, "MikaSpeech")
    configure()
    design.panel(this)
    val query = "?mode=${design.mode}&color=${design.variant}"
    loadUrl(ASSET_ORIGIN + "mobile-dance.html" + query + if (portrait) "#portrait" else "")
}
