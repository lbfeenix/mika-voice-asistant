package cz.mika.mobile

import android.Manifest
import android.app.AlertDialog
import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Typeface
import android.view.Gravity
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.speech.RecognizerIntent
import android.text.InputType
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import androidx.lifecycle.lifecycleScope
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.Instant
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.UUID

class MainActivity : ComponentActivity() {
    private val design by lazy { MikaTheme(this) }
    private val dialogStyle get() = if (design.mode == "light") {
        android.R.style.Theme_Material_Light_Dialog_Alert
    } else {
        android.R.style.Theme_Material_Dialog_Alert
    }
    private lateinit var screen: LinearLayout
    private lateinit var brand: TextView
    private var renderedTheme = ""
    private lateinit var tabs: LinearLayout
    private var pendingGesture: Int? = null
    private var rhythmJob: kotlinx.coroutines.Job? = null
    private var sceneJob: kotlinx.coroutines.Job? = null
    private var avatarSettings = ""
    private var portrait: android.webkit.WebView? = null
    private lateinit var page: LinearLayout
    private lateinit var status: TextView
    private lateinit var editor: EditText
    private val speech by lazy { PhoneSpeech(this) { portrait } }
    private var active = R.string.home
    private var profile = JSONObject()
    private var snapshot = JSONObject()
    private var queue = listOf<JSONObject>()
    private var selected: String? = null
    private var draft = ""
    private var attachment: JSONObject? = null
    private var sending = false
    private val chatLocation = ChatLocation(this)
    private var online = false
    private var cameraUri: Uri? = null
    private val scan = registerForActivityResult(ScanContract()) { result ->
        result.contents?.let { pair(it) }
    }
    private var microphoneButton: Button? = null
    private val recognition: PhoneInput by lazy {
        PhoneInput(this, lifecycleScope, speech.settings, ::recognizedText) {
            microphoneButton?.setText(recognition.title)
        }
    }

    private val microphonePermission = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) recognition.start() else toast(R.string.stt_unavailable)
    }

    private val dictate = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        it.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
            ?.let(::recognizedText)
    }

    private fun recognizedText(recognized: String) {
        if (text().isBlank() && (startSoloDance(recognized) || startGesture(recognized))) {
            setDraft("")
        } else {
            setDraft((text() + " " + recognized).trimStart())
        }
    }

    private fun chooseSpeech(kind: String) = runTask {
        val engine = if (kind == "tts") speech.engineForSettings() else null
        speech.settings.choose(kind, dialogStyle, engine) {
            if (kind == "stt") recognition.cancel() else speech.stop()
            render(active)
        }
    }

    private fun speechSettings() {
        for ((key, title) in listOf("stt" to R.string.stt, "tts" to R.string.tts)) {
            button(page, title) { chooseSpeech(key) }.apply {
                text = getString(title) + " · " + getString(speech.settings.mode(key).label)
            }
        }
    }

    private fun startInput() {
        speech.stop()
        when (speech.settings.input) {
            VoiceOutput.MUTE -> chooseSpeech("stt")
            VoiceOutput.PHONE -> {
                val intent = speechIntent(speech.settings.recognition)
                try {
                    dictate.launch(intent)
                } catch (error: android.content.ActivityNotFoundException) {
                    toast(R.string.stt_unavailable)
                }
            }
            else -> if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) ==
                PackageManager.PERMISSION_GRANTED) {
                recognition.start()
            } else {
                microphonePermission.launch(Manifest.permission.RECORD_AUDIO)
            }
        }
    }

    private val cameraPermission = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) takePhoto() else toast(R.string.unavailable)
    }
    private val photo = registerForActivityResult(ActivityResultContracts.TakePicture()) { success ->
        cameraUri?.let { uri ->
            if (success) attach(uri)
            else contentResolver.delete(uri, null, null)
        }
        cameraUri = null
    }
    private val notifications = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { if (it) Reminders.schedule(this) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = column()
        screen = root
        root.setOnApplyWindowInsetsListener { view, insets ->
            val bars = androidx.core.view.WindowInsetsCompat.toWindowInsetsCompat(insets, view)
                .getInsets(androidx.core.view.WindowInsetsCompat.Type.systemBars())
            view.setPadding(bars.left + dp(12), bars.top + dp(8), bars.right + dp(12), bars.bottom)
            insets
        }
        val header = LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(6), dp(6), dp(6), dp(14))
            spaceChildren(14)
        }
        root.addView(header)
        brand = TextView(this).apply {
            text = applicationInfo.loadLabel(packageManager)
            textSize = 28f
            letterSpacing = -0.06f
            setTypeface(typeface, Typeface.BOLD)
        }
        header.addView(brand)
        status = TextView(this).apply {
            textSize = 12f
            gravity = Gravity.END
        }
        header.addView(status, LinearLayout.LayoutParams(0, -2, 1f))
        val navigation = LinearLayout(this).apply { spaceChildren(6) }
        root.addView(HorizontalScrollView(this).apply {
            isFillViewport = true
            isHorizontalScrollBarEnabled = false
            addView(navigation)
        })
        listOf(R.string.home, R.string.chat, R.string.today, R.string.inbox, R.string.settings)
            .forEach { tab ->
                button(navigation, tab) { render(tab) }.apply {
                    layoutParams = LinearLayout.LayoutParams(-2, -2, 1f)
                    tag = tab
                }
            }
        tabs = navigation
        page = column().apply {
            spaceChildren()
            setPadding(dp(16), dp(18), dp(16), dp(18))
        }
        root.addView(ScrollView(this).apply {
            setPadding(0, dp(12), 0, dp(12))
            addView(page, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        }, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(root)
        if (Build.VERSION.SDK_INT >= 33) notifications.launch(Manifest.permission.POST_NOTIFICATIONS)
        cameraUri = savedInstanceState?.getString("camera")?.let(Uri::parse)
        selected = savedInstanceState?.getString("conversation")
        draft = savedInstanceState?.getString("draft").orEmpty()
        loadData()
        render(savedInstanceState?.getInt("tab") ?: R.string.home)
        if (savedInstanceState == null) receive(intent)
        Sync.schedule(this, true)
        Reminders.schedule(this)
        if (profile.has("token")) refresh()
    }

    override fun onSaveInstanceState(state: Bundle) {
        state.putString("camera", cameraUri?.toString())
        state.putString("conversation", selected)
        state.putInt("tab", active)
        state.putString("draft", text())
        super.onSaveInstanceState(state)
    }

    private fun receive(incoming: Intent) {
        if (incoming.action == Intent.ACTION_SEND) {
            val shared = incoming.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString().orEmpty()
            setDraft(shared)
            render(R.string.chat)
            @Suppress("DEPRECATION")
            incoming.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)?.let { attach(it) }
        } else if (incoming.action == "cz.mika.mobile.NOTE") {
            render(R.string.chat)
            editor.requestFocus()
        } else if (incoming.data?.authority == "reminder") {
            val item = Reminders.all(this).find { it.getString("id") == incoming.data?.lastPathSegment }
            if (item != null) {
                val title = item.getString("title")
                if (incoming.action == "read") speech.speak(title)
                else {
                    setDraft(title + "\n")
                    render(R.string.chat)
                }
            }
        }
    }

    override fun onPause() {
        sceneJob?.cancel()
        rhythmJob?.cancel()
        portrait?.onPause()
        recognition.cancel()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        loadData()
        if (renderedTheme != design.key) render(active)
        sceneJob = lifecycleScope.watchScene(this) { current ->
            applyScene(current)
            syncRhythm()
        }
        if (active == R.string.chat) portrait?.onResume()
        syncRhythm()
    }

    override fun onDestroy() {
        portrait?.let {
            (it.parent as? ViewGroup)?.removeView(it)
            it.destroy()
        }
        speech.shutdown()
        super.onDestroy()
    }

    private fun column() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
    }

    private fun row(parent: LinearLayout = page): LinearLayout {
        val line = LinearLayout(this).apply { spaceChildren() }
        parent.addView(HorizontalScrollView(this).apply {
            isFillViewport = true
            addView(line)
        })
        return line
    }

    private fun label(parent: LinearLayout, value: String, size: Float = 14f) =
        TextView(this).apply {
            text = value
            textSize = size
            setTextColor(design.color("text"))
            setLineSpacing(0f, 1.25f)
            if (size >= 18f) setTypeface(typeface, Typeface.BOLD)
            setTextIsSelectable(true)
            parent.addView(this)
        }

    private fun button(parent: LinearLayout, title: Int, action: () -> Unit) =
        Button(this).apply {
            setText(title)
            val primary = title in listOf(R.string.voice, R.string.send, R.string.scan, R.string.save)
            design.button(this, primary)
            setOnClickListener {
                try {
                    action()
                } catch (error: Exception) {
                    report(error)
                }
            }
            parent.addView(this)
        }

    private fun field(title: Int, initial: String) = EditText(this).apply {
        setHint(title)
        setText(initial)
        inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
        minLines = 2
        maxLines = 8
        design.field(this)
        page.addView(this)
    }

    private fun toast(id: Int) = Toast.makeText(this, id, Toast.LENGTH_LONG).show()

    private fun report(error: Exception) {
        if (error is CancellationException) throw error
        status.text = getString(R.string.failed) + " · " +
            (if (error is ApiFailure) error.message else error.javaClass.simpleName)
    }

    private fun runTask(work: suspend () -> Unit) {
        lifecycleScope.launch {
            try {
                work()
            } catch (error: Exception) {
                report(error)
            }
        }
    }

    private fun loadData() {
        profile = Vault.read(this, "profile")
        snapshot = Vault.read(this, "snapshot")
        applyScene(snapshot)
        queue = Vault.pending(this)
    }

    private fun applyScene(current: JSONObject) {
        snapshot = current
        speech.settings.sync(current)
        design.sync(snapshot)
        val settings = snapshot.optJSONObject("avatar")?.optString("version").orEmpty()
        if (settings != avatarSettings) {
            pendingGesture = null
            portrait?.evaluateJavascript("window.MikaDance?.refresh()", null)
            avatarSettings = settings
        }
    }

    private fun refresh() = runTask {
        status.setText(R.string.sync)
        try {
            withContext(Dispatchers.IO) { Sync.refresh(applicationContext, true) }
            online = profile.has("token")
        } catch (error: Exception) {
            online = false
            loadData()
            render(active)
            throw error
        }
        loadData()
        render(active)
    }

    private fun pair(data: String) = runTask {
        status.setText(R.string.pairing)
        withContext(Dispatchers.IO) {
            val result = pairPhone(data, Build.MODEL)
            saveSnapshot(applicationContext, MobileApi(result.first), result.second, result.first)
        }
        loadData()
        online = true
        render(R.string.home)
        refresh()
    }

    private fun conversations() = snapshot.optJSONArray("conversations")?.objects().orEmpty()

    private fun conversation() = conversations().firstOrNull {
        selected == null || it.getString("id") == selected
    }

    private fun text() = if (::editor.isInitialized) editor.text.toString() else draft

    private fun setDraft(value: String) {
        draft = value
        if (::editor.isInitialized) editor.setText(value)
    }

    private fun render(tab: Int) {
        if (renderedTheme != design.key) {
            renderedTheme = design.key
            design.window(this)
            screen.setBackgroundColor(design.color("bg"))
            brand.setTextColor(design.color("text"))
            status.setTextColor(design.color("muted"))
            design.panel(page)
            portrait?.let { design.style(it) }
        }
        if (tab != active) recognition.cancel()
        draft = text()
        active = tab
        portrait?.onPause()
        if (tab != R.string.chat) rhythmJob?.cancel()
        microphoneButton = null
        page.removeAllViews()
        for (index in 0 until tabs.childCount) {
            val control = tabs.getChildAt(index) as Button
            design.button(control, selected = control.tag == tab)
            control.setPadding(dp(11), dp(10), dp(11), dp(10))
            if (control.isSelected) control.post {
                control.requestRectangleOnScreen(android.graphics.Rect(0, 0, control.width, control.height))
            }
        }
        status.text = listOf(
            getString(when {
                !profile.has("token") -> R.string.unpaired
                online -> R.string.connected
                else -> R.string.offline
            }),
            snapshot.optString("generatedAt").takeIf { it.isNotBlank() }?.let {
                getString(R.string.last) + " " + localTime(it)
            },
            getString(R.string.pending) + " " + queue.size
        ).filterNotNull().joinToString(" · ")
        when (tab) {
            R.string.settings -> connection()
            R.string.today -> today()
            R.string.inbox -> inbox()
            else -> composer(tab == R.string.home)
        }
    }

    private fun localTime(iso: String) = Instant.parse(iso).atZone(java.time.ZoneId.systemDefault())
        .format(DateTimeFormatter.ofLocalizedDateTime(FormatStyle.SHORT))

    private fun selectTheme(key: String?) {
        val local = page.findViewWithTag<EditText>(R.string.local)?.text?.toString()
        val vpn = page.findViewWithTag<EditText>(R.string.vpn)?.text?.toString()
        design.choose(key)
        render(R.string.settings)
        local?.let { page.findViewWithTag<EditText>(R.string.local)?.setText(it) }
        vpn?.let { page.findViewWithTag<EditText>(R.string.vpn)?.setText(it) }
    }

    private fun appearance() {
        label(page, getString(R.string.appearance), 22f)
        page.addView(android.widget.CheckBox(this).apply {
            setText(R.string.desktop_theme)
            isChecked = design.followsDesktop
            design.style(this)
            setOnCheckedChangeListener { _, checked -> selectTheme(if (checked) null else design.key) }
        })
        label(page, getString(R.string.theme)).setTextColor(design.color("muted"))
        val modes = LinearLayout(this).apply { spaceChildren() }
        page.addView(modes)
        for ((key, title) in listOf("light" to R.string.light, "dark" to R.string.dark)) {
            button(modes, title) { selectTheme("$key-${design.variant}") }.apply {
                layoutParams = LinearLayout.LayoutParams(0, -2, 1f)
                design.button(this, selected = design.mode == key)
            }
        }
        val colors = listOf(
            "amber" to R.string.amber,
            "blue" to R.string.blue,
            "gray" to R.string.gray,
            "green" to R.string.green,
            "rose" to R.string.rose,
            "turquoise" to R.string.turquoise,
            "violet" to R.string.violet,
        ).sortedBy { getString(it.second) }
        val selected = colors.first { it.first == design.variant }.second
        label(page, getString(R.string.color_variant) + " · " + getString(selected))
            .setTextColor(design.color("muted"))
        val swatches = row()
        for ((color, title) in colors) {
            val key = design.mode + "-" + color
            button(swatches, title) { selectTheme(key) }.apply {
                contentDescription = getString(title)
                isSelected = title == selected
                text = if (isSelected) "✓" else ""
                setTextColor(design.color("accent-ink", key))
                setPadding(0, 0, 0, 0)
                background = android.graphics.drawable.GradientDrawable().apply {
                    shape = android.graphics.drawable.GradientDrawable.OVAL
                    setColor(design.color("accent", key))
                }
                layoutParams = LinearLayout.LayoutParams(dp(48), dp(48))
            }
        }
    }

    private fun connection() {
        speechSettings()
        appearance()
        label(page, getString(R.string.connection), 22f)
        if (!profile.has("token")) {
            button(page, R.string.scan) {
                scan.launch(ScanOptions().setDesiredBarcodeFormats(ScanOptions.QR_CODE)
                    .setBeepEnabled(false).setOrientationLocked(false))
            }
        } else {
            label(page, profile.getString("userId") + " · " + profile.getString("deviceId"))
            button(page, R.string.privacy_phone) {
                AlertDialog.Builder(this, dialogStyle).setMessage(R.string.forget_phone)
                    .setNegativeButton(android.R.string.cancel, null)
                    .setPositiveButton(R.string.erase) { _, _ ->
                        runTask {
                            withContext(Dispatchers.IO) { Sync.disconnect(applicationContext) }
                            setDraft("")
                            attachment = null
                            selected = null
                            online = false
                            loadData()
                            render(R.string.settings)
                        }
                    }.show()
            }
            val local = field(R.string.local, profile.getString("url")).apply { tag = R.string.local }
            val vpn = field(R.string.vpn, profile.optString("vpn")).apply { tag = R.string.vpn }
            button(page, R.string.save) {
                val next = JSONObject(profile.toString())
                next.put("url", origin(local.text.toString()))
                next.put("vpn", vpn.text.toString().takeIf { it.isNotBlank() }?.let(::origin) ?: "")
                Vault.save(this, "profile", next)
                profile = next
                refresh()
            }
        }
        button(page, R.string.watches) { startActivity(Intent(this, HealthActivity::class.java)) }
    }

    private fun chooseProject() {
        val projects = snapshot.optJSONArray("projects")?.objects().orEmpty()
        val titles = projects.map { it.getString("title") }
        AlertDialog.Builder(this, dialogStyle).setItems(titles.toTypedArray()) { _, index ->
            val project = projects[index]
            val ids = project.getJSONArray("conversationIds")
            val linked = conversations().filter { it.getString("id") in
                (0 until ids.length()).map { position -> ids.getString(position) } }
            val names = linked.map { it.optString("title") }
            val dialog = AlertDialog.Builder(this, dialogStyle).setTitle(project.getString("title"))
            if (linked.isEmpty()) {
                dialog.setMessage(project.optString("summary") + "\n" + getString(R.string.unknown_project))
            } else {
                dialog.setItems(names.toTypedArray()) { _, choice ->
                    selected = linked[choice].getString("id")
                    render(R.string.chat)
                }
            }
            dialog.show()
        }.show()
    }

    private fun updateActivity() {
        portrait?.evaluateJavascript("window.MikaDance?.thinking($sending)", null)
    }

    private fun syncRhythm() {
        val face = portrait ?: return
        if (active == R.string.chat && snapshot.pcMusicEnabled()) {
            if (rhythmJob?.isActive != true) rhythmJob = lifecycleScope.followPC(this, face)
        } else {
            rhythmJob?.cancel()
            face.evaluateJavascript("window.MikaDance?.onPCFrame(null)", null)
        }
    }

    private fun playGesture() {
        val face = portrait ?: return
        val reaction = pendingGesture ?: return
        pendingGesture = null
        face.evaluateJavascript("window.MikaDance?.play($reaction)", null)
    }

    private fun startGesture(question: String): Boolean {
        if (attachment != null) return false
        val index = animationCommand(snapshot, question) ?: return false
        val reaction = snapshot.getJSONObject("avatar").getJSONArray("commands").getJSONObject(index)
        val replies = reaction.getJSONArray("text")
        val reply = if (replies.length() > 0) {
            replies.getString((0 until replies.length()).random())
        } else ""
        pendingGesture = index
        render(R.string.chat)
        if (reply.isNotBlank()) {
            status.text = reply
            speech.reply(reply)
        }
        return true
    }

    private fun composer(home: Boolean) {
        if (!profile.has("token")) button(page, R.string.scan) { render(R.string.settings) }
        if (!home) {
            val face = portrait ?: createAvatarView(this, true, design, speech, onLoaded = {
                portrait?.tag = true
                updateActivity()
                playGesture()
            }).also { portrait = it }
            page.addView(face, LinearLayout.LayoutParams(-1, dp(174)))
            face.onResume()
            syncRhythm()
            if (face.tag == true) playGesture()
        }
        val controls = row()
        button(controls, R.string.sync) { refresh() }
        button(controls, R.string.dance) { startActivity(DanceActivity.intent(this)) }
        button(controls, R.string.portrait) { startActivity(DanceActivity.intent(this, true)) }
        if (home) mergeReminders(snapshot, queue).firstOrNull()?.let { showReminder(it) }
        val current = conversation()
        val title = current?.optString("title") ?: getString(R.string.new_chat)
        val select = button(page, R.string.select) {
            val rows = conversations()
            val titles = listOf(getString(R.string.new_chat)) + rows.map { it.optString("title") }
            AlertDialog.Builder(this, dialogStyle).setItems(titles.toTypedArray()) { _, index ->
                selected = if (index == 0) "" else rows[index - 1].getString("id")
                render(R.string.chat)
            }.show()
        }
        select.text = title
        if ((snapshot.optJSONArray("projects")?.length() ?: 0) > 0) {
            button(page, R.string.project) { chooseProject() }
        }
        val messages = current?.optJSONArray("lastMessages")?.objects().orEmpty()
        messages.takeLast(if (home) 1 else 20).forEach {
            val mine = it.optString("role") == "user"
            val content = it.optString("content")
            label(page, content).apply {
                if (!mine) text = chatText(content)
                background = if (mine) design.box("user-bg", "user-border") else design.box("surface", "line")
                setPadding(dp(20), dp(17), dp(20), dp(17))
                layoutParams = LinearLayout.LayoutParams(-2, -2).apply {
                    gravity = if (mine) Gravity.END else Gravity.START
                    if (mine) marginStart = dp(26) else marginEnd = dp(26)
                }
            }
        }
        editor = field(R.string.question, draft)
        attachment?.let {
            label(page, it.getString("name"))
            button(page, R.string.clear) {
                attachment = null
                render(active)
            }
        }
        val actions = row()
        microphoneButton = button(actions, R.string.voice) { startInput() }.apply {
            setText(recognition.title)
        }
        button(actions, R.string.send) { send() }.isEnabled = !sending
        button(actions, R.string.quick) { saveNote() }
        button(actions, R.string.photo) {
            if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                takePhoto()
            } else {
                cameraPermission.launch(Manifest.permission.CAMERA)
            }
        }
        val voice = row()
        button(voice, R.string.voice_options) {
            val titles = arrayOf(getString(R.string.stt), getString(R.string.tts))
            AlertDialog.Builder(this, dialogStyle).setItems(titles) { _, index ->
                chooseSpeech(if (index == 0) "stt" else "tts")
            }.show()
        }
        button(voice, R.string.listen) { speech.speak(answer()) }
        button(voice, R.string.stop) { speech.stop() }
    }

    private fun answer() = conversation()?.optJSONArray("lastMessages")?.objects()
        ?.lastOrNull { it.optString("role") == "assistant" }?.optString("content").orEmpty()

    private fun takePhoto() {
        val folder = File(cacheDir, "camera").apply { mkdirs() }
        val file = File.createTempFile("photo", ".jpg", folder)
        val uri = FileProvider.getUriForFile(this, packageName + ".files", file)
        cameraUri = uri
        photo.launch(uri)
    }

    private fun attach(uri: Uri) = runTask {
        require(uri.scheme == "content")
        attachment = withContext(Dispatchers.IO) {
            val mime = contentResolver.getType(uri)
            val ext = mapOf("image/jpeg" to "jpg", "image/png" to "png", "image/webp" to "webp",
                "application/pdf" to "pdf")[mime]
            val limit = 5 * 1024 * 1024
            val bytes = contentResolver.openInputStream(uri)?.use { stream ->
                val buffer = java.io.ByteArrayOutputStream()
                val block = ByteArray(32768)
                while (buffer.size() <= limit) {
                    val count = stream.read(block)
                    if (count < 0) break
                    buffer.write(block, 0, count)
                }
                buffer.toByteArray()
            }
            if (ext == null || bytes == null || bytes.size !in 1..limit) {
                error(getString(R.string.unsupported))
            }
            if (uri.authority == packageName + ".files") contentResolver.delete(uri, null, null)
            JSONObject().put("name", "share.$ext").put("mime", mime)
                .put("data", Base64.encodeToString(bytes, Base64.NO_WRAP))
        }
        render(R.string.chat)
    }

    private fun saveNote() {
        val value = text().trim()
        if (value.isEmpty() && attachment == null) return toast(R.string.input)
        val payload = JSONObject().put("text", value).put("attachment", attachment)
            .put("conversationId", conversation()?.opt("id"))
        Vault.enqueue(this, "note", payload)
        editor.text.clear()
        attachment = null
        Sync.schedule(this)
        loadData()
        render(R.string.inbox)
        toast(R.string.saved)
    }

    private fun startSoloDance(command: String): Boolean {
        if (attachment != null) return false
        val reaction = snapshot.optJSONObject("danceCommand") ?: return false
        val phrases = reaction.optJSONArray("phrases") ?: return false
        val triggers = List(phrases.length()) { phrases.getString(it) }
        if (!matchesDanceCommand(command, reaction.optString("address"), triggers)) return false
        startActivity(DanceActivity.intent(this, soloDance = true))
        return true
    }

    private suspend fun waitForReply(api: MobileApi, sent: JSONObject, previousId: Long?): JSONObject? {
        val turnId = sent.optString("turnId")
        val timeout = sent.optInt("timeoutSeconds", 120).coerceIn(120, 3600)
        val deadline = android.os.SystemClock.elapsedRealtime() + timeout * 1000L
        while (android.os.SystemClock.elapsedRealtime() < deadline) {
            delay(2000)
            if (turnId.isNotBlank()) {
                val result = withContext(Dispatchers.IO) {
                    api.call("chat?turnId=" + Uri.encode(turnId))
                }
                if (result.optString("status") !in listOf("pending", "streaming")) return result
            } else {
                // Older PCs only expose the conversation snapshot.
                withContext(Dispatchers.IO) { Sync.refresh(applicationContext) }
                loadData()
                val chat = conversations().firstOrNull { it.optString("id") == sent.optString("conversationId") }
                val last = chat?.optJSONArray("lastMessages")?.objects()?.lastOrNull()
                if (last?.optString("role") == "assistant" && last.optLong("id") != previousId &&
                    last.optString("status") in listOf("complete", "error", "interrupted")) return last
            }
        }
        return null
    }

    private fun send() {
        if (sending) return
        val question = text().trim()
        if (startSoloDance(question) || startGesture(question)) {
            setDraft("")
            return
        }
        if (!profile.has("token")) return toast(R.string.unpaired)
        if (question.isEmpty() && attachment == null) return toast(R.string.input)
        val body = JSONObject().put("question", question)
            .put("conversationId", conversation()?.opt("id") ?: JSONObject.NULL)
            .put("speak", false)
        attachment?.let {
            body.put("attachments", JSONArray().put(JSONObject()
                .put("name", it.getString("name")).put("data", it.getString("data"))))
        }
        val previousId = conversation()?.optJSONArray("lastMessages")?.objects()
            ?.lastOrNull { it.optString("role") == "assistant" }?.optLong("id")
        sending = true
        updateActivity()
        status.setText(R.string.waiting)
        runTask {
            try {
                chatLocation.attachTo(body)
                val api = MobileApi(profile)
                val sent = withContext(Dispatchers.IO) { api.chat(body) }
                val acceptedChat = sent.optString("conversationId")
                if (text().trim() == question) editor.text.clear()
                attachment = null
                selected = acceptedChat.takeIf { it.isNotBlank() }
                if (active == R.string.chat || active == R.string.home) {
                    render(R.string.chat)
                    status.setText(R.string.waiting)
                }
                val result = waitForReply(api, sent, previousId)
                if (selected == acceptedChat && result != null) {
                    selected = result.optString("conversationId").ifBlank { acceptedChat }
                }
                when (result?.optString("status")) {
                    null -> toast(R.string.answer_pending)
                    "complete" -> result.optString("content").takeIf { it.isNotBlank() }?.let { speech.reply(it) }
                    else -> toast(R.string.answer_failed)
                }
                if (sent.has("turnId")) {
                    withContext(Dispatchers.IO) { Sync.refresh(applicationContext) }
                    loadData()
                }
                online = true
                if (active == R.string.chat || active == R.string.home) active = R.string.chat
            } catch (error: java.io.IOException) {
                online = false
                status.text = if (error is ApiFailure) error.message else getString(R.string.error_live)
            } finally {
                sending = false
                updateActivity()
                if (online && (active == R.string.chat || active == R.string.home)) render(active)
            }
        }
    }

    private fun inbox() {
        val notes = (snapshot.optJSONArray("notes")?.objects().orEmpty() + queue)
            .filter { it.optString("type") == "note" }.distinctBy { it.getString("id") }
        notes.asReversed().forEach { item ->
            val payload = item.getJSONObject("payload")
            val file = payload.optJSONObject("attachment")
            label(page, payload.optString("text") + " " + file?.optString("name").orEmpty())
            button(page, R.string.open) {
                runTask {
                    val source = profile
                    val resolved = if (file != null && !file.has("data")) {
                        val id = Uri.encode(item.getString("id"))
                        withContext(Dispatchers.IO) {
                            MobileApi(source).call("attachment?id=$id").getJSONObject("attachment")
                        }
                    } else file
                    if (source !== profile || active != R.string.inbox) return@runTask
                    setDraft(payload.optString("text"))
                    attachment = resolved
                    selected = if (payload.isNull("conversationId")) null else payload.getString("conversationId")
                    render(R.string.chat)
                }
            }
        }
        if (notes.isEmpty()) label(page, getString(R.string.nothing))
        button(page, R.string.sync) { refresh() }
    }

    private fun today() {
        val lines = mutableListOf<String>()
        val shared = snapshot.optJSONArray("health")?.objects().orEmpty()
            .map { it.getJSONObject("payload") }
            .filter { it.optString("date") == java.time.LocalDate.now().toString() }
            .associateBy { it.optString("metric") }
        if (shared.isNotEmpty()) {
            val summary = HealthMetric.values().mapNotNull { metric ->
                val entry = shared[metric.name] ?: return@mapNotNull null
                val value = when (metric) {
                    HealthMetric.STEPS -> entry.getLong("value").toString()
                    HealthMetric.DISTANCE -> getString(R.string.watch_distance, entry.getDouble("value") / 1000)
                    HealthMetric.SLEEP -> {
                        val minutes = entry.getLong("value")
                        getString(R.string.watch_sleep, minutes / 60, minutes % 60)
                    }
                    HealthMetric.EXERCISE -> entry.optJSONArray("value")?.length()?.toString()
                        ?: entry.getInt("value").toString()
                }
                "${metric.label} · $value"
            }.joinToString("\n")
            label(page, getString(R.string.health_summary) + "\n" + summary)
            lines.add(summary)
        }
        for ((key, title) in listOf("calendar" to R.string.calendar, "tasks" to R.string.tasks,
            "weather" to R.string.weather)) {
            val block = snapshot.optJSONObject(key)
            val entries = snapshot.optJSONArray(key) ?: block?.optJSONArray("items")
                ?: block?.optJSONArray("events")
            val values = entries?.objects().orEmpty().map {
                it.optString("text", it.optString("title", it.optString("summary", it.optString("message"))))
            }.filter { it.isNotBlank() }.toMutableList()
            block?.optJSONObject("data")?.optString("summary")?.let { values.add(it) }
            val line = getString(title) + "\n" + values.joinToString("\n").ifBlank {
                getString(R.string.nothing)
            }
            label(page, line)
            lines.add(line)
        }
        label(page, getString(R.string.results), 20f)
        snapshot.optJSONArray("results")?.objects().orEmpty().forEach { task ->
            val summary = task.optString("title") + "\n" + task.optString("text")
            label(page, summary)
            lines.add(summary)
            button(page, R.string.reply) {
                setDraft(summary + "\n")
                selected = ""
                render(R.string.chat)
            }
        }
        val read = queue.filter { it.optString("type") == "read" }
            .map { it.getJSONObject("payload").getInt("id") }.toSet()
        snapshot.optJSONArray("notifications")?.objects().orEmpty().forEach { notice ->
            val id = notice.getInt("id")
            label(page, notice.optString("text"))
            lines.add(notice.optString("text"))
            val actions = row()
            if (notice.isNull("readAt") && id !in read) {
                button(actions, R.string.mark_read) {
                    Vault.enqueue(this, "read", JSONObject().put("id", id))
                    Sync.schedule(this)
                    loadData()
                    render(active)
                }
            }
            button(actions, R.string.reply) {
                val value = notice.optString("text") + "\n"
                setDraft(value)
                render(R.string.chat)
            }
        }
        label(page, getString(R.string.reminders), 20f)
        mergeReminders(snapshot, queue).forEach {
            lines.add(it.getString("title"))
            showReminder(it)
        }
        button(page, R.string.new_reminder) { createReminder() }
        button(page, R.string.today_read) { speech.speak(lines.joinToString(". ")) }
        button(page, R.string.stop) { speech.stop() }
        button(page, R.string.watches) { startActivity(Intent(this, HealthActivity::class.java)) }
        button(page, R.string.sync) { refresh() }
    }

    private fun showReminder(item: JSONObject) {
        label(page, localTime(item.getString("dueAt")) + " · " + item.getString("title"))
        val actions = row()
        fun update(done: Boolean) {
            Reminders.change(this, reminder(item.getString("id"), item.getString("title"),
                Instant.now().plusSeconds(600), done))
            loadData()
            render(active)
        }
        button(actions, R.string.done) { update(true) }
        button(actions, R.string.later) { update(false) }
        button(actions, R.string.reply) {
            setDraft(item.getString("title") + "\n")
            render(R.string.chat)
        }
    }

    private fun createReminder() {
        val title = EditText(this).apply {
            hint = getString(R.string.new_reminder)
            design.field(this)
        }
        AlertDialog.Builder(this, dialogStyle).setView(title).setPositiveButton(R.string.`when`) { _, _ ->
            val value = title.text.toString().trim()
            if (value.length !in 1..120) return@setPositiveButton toast(R.string.input)
            val now = ZonedDateTime.now().plusMinutes(10)
            DatePickerDialog(this, dialogStyle, { _, year, month, day ->
                TimePickerDialog(this, dialogStyle, { _, hour, minute ->
                    val due = ZonedDateTime.of(year, month + 1, day, hour, minute, 0, 0, now.zone)
                    Reminders.change(this, reminder(UUID.randomUUID().toString(), value, due.toInstant()))
                    loadData()
                    render(active)
                }, now.hour, now.minute, true).show()
            }, now.year, now.monthValue - 1, now.dayOfMonth).show()
        }.show()
    }
}
