package cz.mika.mobile

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.KeyStore
import java.time.Instant
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

fun JSONArray.objects() = (0 until length()).map { getJSONObject(it) }

object Vault {
    private const val alias = "mika-state-v1"

    private val key: SecretKey by lazy {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        store.getKey(alias, null) as? SecretKey ?: run {
            val generator = KeyGenerator.getInstance("AES", "AndroidKeyStore")
            generator.init(
                KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or
                    KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .build()
            )
            generator.generateKey()
        }
    }

    private fun file(context: Context, name: String) = AtomicFile(File(context.noBackupFilesDir, name))

    @Synchronized
    fun read(context: Context, name: String): JSONObject {
        val file = file(context, name)
        if (!file.baseFile.exists()) return JSONObject()
        val bytes = file.readFully()
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, bytes, 0, 12))
        cipher.updateAAD(name.toByteArray())
        return JSONObject(String(cipher.doFinal(bytes, 12, bytes.size - 12), Charsets.UTF_8))
    }

    @Synchronized
    fun save(context: Context, name: String, data: JSONObject) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key)
        cipher.updateAAD(name.toByteArray())
        val bytes = cipher.doFinal(data.toString().toByteArray())
        val file = file(context, name)
        val output = file.startWrite()
        try {
            output.write(cipher.iv)
            output.write(bytes)
            file.finishWrite(output)
        } catch (error: Exception) {
            file.failWrite(output)
            throw error
        }
    }

    @Synchronized
    fun enqueue(context: Context, type: String, payload: JSONObject) {
        val item = JSONObject().put("id", UUID.randomUUID().toString())
            .put("createdAt", Instant.now().toString()).put("type", type).put("payload", payload)
        save(context, "out-" + item.getString("id"), item)
    }

    @Synchronized
    fun pending(context: Context): List<JSONObject> {
        val files = checkNotNull(context.noBackupFilesDir.listFiles())
        return files.filter { it.name.matches(Regex("out-[a-f0-9-]{36}")) }
            .map { read(context, it.name) }.sortedBy { it.getString("createdAt") }
    }

    @Synchronized
    fun remove(context: Context, item: JSONObject) {
        val id = UUID.fromString(item.getString("id"))
        file(context, "out-$id").delete()
    }
}
