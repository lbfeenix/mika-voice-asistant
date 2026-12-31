package cz.mika.mobile

import org.json.JSONObject
import java.io.IOException
import java.io.InputStream
import java.net.URLEncoder
import java.net.URI
import java.security.MessageDigest
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.time.ZonedDateTime
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.X509TrustManager

fun origin(input: String): String {
    val uri = URI(input.trim())
    require(uri.scheme == "https" && uri.host != null && uri.userInfo == null)
    require(uri.path in listOf("", "/") && uri.query == null && uri.fragment == null)
    require(uri.port == -1 || uri.port in 1..65535)
    return uri.toASCIIString().trimEnd('/')
}

class ApiFailure(val status: Int, message: String) : IOException(message)

internal fun clientClock(now: ZonedDateTime = ZonedDateTime.now()): JSONObject = JSONObject()
    .put("utc", now.toInstant().toString())
    .put("timezone", now.zone.id.takeUnless { ':' in it }.orEmpty())
    .put("offset_minutes", now.offset.totalSeconds / 60)

class MobileApi(private val profile: JSONObject) {
    private val pin = profile.getString("fingerprint").also {
        require(it.matches(Regex("[a-f0-9]{64}")))
    }

    private val trust = object : X509TrustManager {
        override fun getAcceptedIssuers() = emptyArray<X509Certificate>()

        override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) {
            throw CertificateException("Client certificates are unsupported")
        }

        override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {
            val leaf = chain.firstOrNull() ?: throw CertificateException("Missing certificate")
            leaf.checkValidity()
            val actual = MessageDigest.getInstance("SHA-256").digest(leaf.encoded)
                .joinToString("") { "%02x".format(it) }
            if (actual != pin) throw CertificateException("PC certificate changed")
        }
    }

    private val tls = SSLContext.getInstance("TLS").apply {
        init(null, arrayOf(trust), null)
    }

    private fun request(
        base: String,
        action: String,
        body: JSONObject?,
        download: ((InputStream, Long) -> Unit)? = null,
        microphone: ((java.io.OutputStream) -> Unit)? = null,
    ): JSONObject {
        val url = URI(origin(base) + "/api/mobile/" + action).toURL()
        val connection = url.openConnection() as HttpsURLConnection
        try {
            connection.sslSocketFactory = tls.socketFactory
            // The QR pins this exact PC certificate across LAN and VPN host aliases.
            connection.setHostnameVerifier { host, session ->
                host == url.host && runCatching {
                    trust.checkServerTrusted(arrayOf(session.peerCertificates[0] as X509Certificate), "")
                }.isSuccess
            }
            connection.instanceFollowRedirects = false
            connection.useCaches = false
            connection.connectTimeout = 4000
            connection.readTimeout = when (action) {
                "stt", "tts" -> 180000
                "chat" -> 120000
                else -> 15000
            }
            if (action != "pair") {
                connection.setRequestProperty("Authorization", "Bearer " + profile.getString("token"))
            }
            if (microphone != null) {
                connection.doOutput = true
                connection.setChunkedStreamingMode(8192)
                connection.setRequestProperty("Content-Type", "application/octet-stream")
                connection.outputStream.use(microphone)
            } else if (body != null) {
                val bytes = body.toString().toByteArray()
                connection.doOutput = true
                connection.setFixedLengthStreamingMode(bytes.size)
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { it.write(bytes) }
            }
            val code = connection.responseCode
            if (code !in 200..299) {
                val message = connection.errorStream?.bufferedReader()?.use { it.readText() }
                throw ApiFailure(code, message?.let {
                    runCatching { JSONObject(it).getString("error") }.getOrNull()
                } ?: "HTTP $code")
            }
            if (download != null) {
                connection.inputStream.use { download(it, connection.contentLengthLong) }
                return JSONObject()
            }
            return JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
        } finally {
            connection.disconnect()
        }
    }

    fun downloadAvatar(id: String, receive: (InputStream, Long) -> Unit) {
        call("avatar?id=" + URLEncoder.encode(id, "UTF-8"), download = receive)
    }

    private var preferred = profile.getString("url")

    fun call(
        action: String,
        body: JSONObject? = null,
        download: ((InputStream, Long) -> Unit)? = null,
    ): JSONObject {
        val alternate = listOf(profile.getString("url"), profile.optString("vpn"))
            .firstOrNull { it.isNotBlank() && it != preferred }
        try {
            return request(preferred, action, body, download)
        } catch (error: IOException) {
            // Live requests may already have reached the PC. Never replay them.
            if (error is ApiFailure || alternate == null || action == "chat") throw error
            return request(alternate, action, body, download).also { preferred = alternate }
        }
    }

    fun transcribe(record: (java.io.OutputStream) -> Unit): String =
        request(preferred, "stt", null, microphone = record).getString("text")

    fun synthesize(text: String, play: (InputStream, Long) -> Unit) {
        request(preferred, "tts", JSONObject().put("text", text), download = play)
    }

    fun chat(body: JSONObject): JSONObject {
        val session = resolve()
        return request(session, "chat", body.put("clientClock", clientClock()))
    }

    private fun resolve(): String {
        val local = profile.getString("url")
        val vpn = profile.optString("vpn")
        val endpoint = try {
            verify(local)
            local
        } catch (error: IOException) {
            if (error is ApiFailure || vpn.isBlank()) throw error
            verify(vpn)
            vpn
        }
        return endpoint
    }

    private fun verify(endpoint: String) {
        val snapshot = request(endpoint, "snapshot?identity=1", null)
        require(snapshot.getString("serverId") == profile.getString("serverId"))
        require(snapshot.getString("userId") == profile.getString("userId"))
    }
}

suspend fun pairPhone(data: String, device: String): Pair<JSONObject, JSONObject> {
    val qr = JSONObject(data)
    require(qr.getInt("v") == 1)
    val profile = JSONObject().put("url", origin(qr.getString("url")))
        .put("fingerprint", qr.getString("fingerprint"))
    qr.optString("vpn").takeIf { it.isNotBlank() }?.let { profile.put("vpn", origin(it)) }
    val result = MobileApi(profile).call("pair", JSONObject()
        .put("code", qr.getString("code")).put("deviceName", device))
    for (field in listOf("serverId", "deviceId", "token", "userId")) {
        profile.put(field, result.getString(field))
    }
    val snapshot = result.getJSONObject("snapshot")
    require(snapshot.getString("serverId") == profile.getString("serverId"))
    require(snapshot.getString("userId") == profile.getString("userId"))
    return profile to snapshot
}
