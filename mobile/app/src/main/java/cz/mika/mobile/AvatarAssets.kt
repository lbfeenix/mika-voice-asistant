package cz.mika.mobile

import android.content.Context
import android.webkit.WebView
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

fun JSONObject.pcMusicEnabled() = optJSONObject("avatar")?.optBoolean("pcMusic") == true

fun CoroutineScope.followPC(
    context: Context,
    view: WebView,
    status: (String) -> Unit = {},
) = launch {
    val profile = withContext(Dispatchers.IO) { Vault.read(context, "profile") }
    if (!profile.has("token")) return@launch status(context.getString(R.string.unpaired))
    val api = MobileApi(profile)
    var sequence: Long? = null
    var previous: Boolean? = null
    var failed = false
    while (isActive) {
        try {
            val frame = withContext(Dispatchers.IO) {
                api.call("rhythm").optJSONObject("frame")
            }
            failed = false
            val playing = frame != null
            if (previous != playing) {
                status(context.getString(if (playing) R.string.pc_music else R.string.pc_waiting))
            }
            val next = frame?.optLong("sequence")
            if (sequence != next || previous == null) {
                view.evaluateJavascript("window.MikaDance?.onPCFrame($frame)", null)
            }
            sequence = next
            previous = playing
            delay(if (playing) 65L else 500L)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: java.io.IOException) {
            if (!failed) {
                failed = true
                status(error.message ?: context.getString(R.string.offline))
            }
            previous = null
            sequence = null
            if (error is ApiFailure && error.status == 401) return@launch
            if (error is ApiFailure && error.status == 403) {
                delay(5000L)
                continue
            }
            delay(1000)
        }
    }
}

fun CoroutineScope.watchScene(context: Context, changed: (JSONObject) -> Unit) = launch {
    val app = context.applicationContext
    val initial = withContext(Dispatchers.IO) { Vault.read(app, "snapshot") }
    var version = initial.optJSONObject("avatar")?.optString("version").orEmpty()
    var voiceVersion = initial.optJSONObject("voice")?.optString("version").orEmpty()
    while (isActive) {
        try {
            val snapshot = withContext(Dispatchers.IO) { Sync.refreshScene(app, version, voiceVersion) }
            if (snapshot != null) {
                version = snapshot.getJSONObject("avatar").getString("version")
                voiceVersion = snapshot.optJSONObject("voice")?.optString("version").orEmpty()
                changed(snapshot)
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            android.util.Log.w("MikaAvatar", "Avatar update failed. Retrying.", error)
        }
        delay(5000L)
    }
}

private fun avatarFolder(context: Context) = File(context.noBackupFilesDir, "avatar")

fun clearAvatar(context: Context) {
    avatarFolder(context).listFiles()?.forEach { file ->
        if (!file.delete()) throw IOException("Could not remove avatar asset.")
    }
}

private fun syncAvatar(context: Context, api: MobileApi, snapshot: JSONObject) {
    val folder = avatarFolder(context)
    val avatar = snapshot.optJSONObject("avatar") ?: return
    val assets = JSONObject()
    val server = snapshot.getString("serverId")
    val keys = mutableSetOf(avatar.getString("model"))
    val motions = avatar.optJSONObject("performance")?.optJSONArray("motions")
    if (motions != null) {
        for (motion in motions.objects()) {
            val id = motion.getString("id")
            if (!id.startsWith("system-")) keys.add(id)
        }
    } else {
        val legacy = avatar.getJSONObject("animations")
        for (id in legacy.keys()) {
            if (!id.startsWith("system-")) keys.add(id)
        }
    }
    keys.remove("builtin")
    if (keys.isNotEmpty() && !folder.isDirectory && !folder.mkdirs()) {
        throw IOException("Could not create avatar folder.")
    }
    for (id in keys) {
        val digest = MessageDigest.getInstance("SHA-256").digest("$server/$id".toByteArray())
        val name = digest.joinToString("") { "%02x".format(it) }
        val target = File(folder, name)
        if (!target.isFile) {
            api.downloadAvatar(id) { input, size ->
                if (size !in 1L..104857600L) throw IOException("Invalid avatar asset size.")
                val temp = File.createTempFile("download", ".tmp", folder)
                try {
                    val count = temp.outputStream().use { input.copyTo(it) }
                    if (count != size || !temp.renameTo(target)) {
                        throw IOException("Incomplete avatar asset.")
                    }
                } finally {
                    if (temp.exists()) temp.delete()
                }
            }
        }
        assets.put(id, name)
    }
    avatar.put("assets", assets)
}

fun saveSnapshot(
    context: Context,
    api: MobileApi,
    snapshot: JSONObject,
    profile: JSONObject? = null,
) {
    syncAvatar(context, api, snapshot)
    if (profile != null) Vault.save(context, "profile", profile)
    Vault.save(context, "snapshot", snapshot)
    val assets = snapshot.optJSONObject("avatar")?.optJSONObject("assets") ?: JSONObject()
    val names = assets.keys().asSequence().map { assets.getString(it) }.toSet()
    avatarFolder(context).listFiles()?.filter { it.name !in names }?.forEach {
        if (!it.delete()) throw IOException("Could not remove obsolete avatar asset.")
    }
}

fun avatarFile(context: Context, name: String): File? {
    if (!name.matches(Regex("[a-f0-9]{64}"))) return null
    return File(avatarFolder(context), name).takeIf { it.isFile }
}
