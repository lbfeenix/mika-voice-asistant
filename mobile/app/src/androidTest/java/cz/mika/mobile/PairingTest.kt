package cz.mika.mobile

import android.util.Base64
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.time.Instant
import java.util.UUID
import javax.net.ssl.SSLException

class PairingTest {
    @Test
    fun pinnedConnectionAndRetry() {
        val input = InstrumentationRegistry.getArguments().getString("testQr")
        assumeTrue(input != null)
        val data = String(Base64.decode(input, Base64.URL_SAFE), Charsets.UTF_8)
        val qr = JSONObject(data)
        require(qr.getString("url").startsWith("https://127.0.0.1:"))
        val wrongPin = JSONObject(data).put("fingerprint", "0".repeat(64))
        val rejected = runCatching { runBlocking { pairPhone(wrongPin.toString(), "Test") } }
        assertTrue(rejected.exceptionOrNull() is SSLException)
        val (profile, initial) = runBlocking { pairPhone(data, "Test") }
        val api = MobileApi(profile)
        val id = UUID.randomUUID().toString()
        val note = JSONObject().put("id", id).put("type", "note")
            .put("createdAt", Instant.now().toString())
            .put("payload", JSONObject().put("text", "Queued once"))
        repeat(2) {
            val result = api.call("sync", JSONObject().put("items", JSONArray().put(note)))
            assertEquals(id, result.getJSONArray("accepted").getString(0))
        }
        val snapshot = api.call("snapshot")
        assertEquals(initial.getString("serverId"), snapshot.getString("serverId"))
        assertEquals(1, snapshot.getJSONArray("notes").objects().count { it.optString("id") == id })
    }
}
