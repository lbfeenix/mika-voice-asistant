package cz.mika.mobile

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject

object Sync {
    private val lock = Mutex()

    fun schedule(context: Context, periodic: Boolean = false) {
        val scheduler = context.getSystemService(JobScheduler::class.java)
        val job = JobInfo.Builder(if (periodic) 1 else 2, ComponentName(context, SyncJob::class.java))
            .setPersisted(true)
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
        if (periodic) job.setPeriodic(900000)
        check(scheduler.schedule(job.build()) == JobScheduler.RESULT_SUCCESS)
    }

    suspend fun disconnect(context: Context) = lock.withLock {
        val manager = context.getSystemService(android.app.NotificationManager::class.java)
        manager.cancelAll()
        Vault.save(context, "profile", JSONObject())
        Vault.save(context, "snapshot", JSONObject())
        clearAvatar(context)
        Vault.save(context, "delivered", JSONObject())
        Vault.pending(context).forEach { Vault.remove(context, it) }
        context.getSharedPreferences("health_connect_sync", Context.MODE_PRIVATE).edit().clear().apply()
        HealthMetric.values().forEach { HealthPrivacySettings(context).setPcSharingEnabled(it, false) }
        Reminders.schedule(context)
    }

    suspend fun refreshScene(context: Context, version: String, voiceVersion: String): JSONObject? =
        lock.withLock {
            val profile = Vault.read(context, "profile")
            if (!profile.has("token")) return@withLock null
            val api = MobileApi(profile)
            val query = android.net.Uri.Builder()
                .appendQueryParameter("version", version)
                .appendQueryParameter("voice", voiceVersion.ifBlank { "initial" })
                .build().encodedQuery
            val response = api.call("scene?$query")
            val avatar = response.optJSONObject("avatar")
            val voice = response.optJSONObject("voice")
            if (avatar == null && voice == null) return@withLock null
            val snapshot = Vault.read(context, "snapshot")
            require(snapshot.getString("serverId") == profile.getString("serverId"))
            if (voice != null) snapshot.put("voice", voice)
            if (avatar != null) {
                snapshot.put("avatar", avatar)
                snapshot.put("danceCommand", avatar.getJSONObject("danceCommand"))
                saveSnapshot(context, api, snapshot)
            } else {
                Vault.save(context, "snapshot", snapshot)
            }
            snapshot
        }

    suspend fun refresh(context: Context, collectHealth: Boolean = false) = lock.withLock {
        val profile = Vault.read(context, "profile")
        if (!profile.has("token")) return@withLock
        val api = MobileApi(profile)
        var failure: Exception? = null
        if (collectHealth && HealthPrivacySettings(context).pcSharingEnabledMetrics().isNotEmpty()) {
            try {
                HealthSync.collect(context) { payload -> Vault.enqueue(context, "health", payload) }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                // A Health Connect outage must not delay regular notes or reminders.
                failure = error
            }
        }
        val delivered = mutableListOf<JSONObject>()
        for (item in Vault.pending(context)) {
            if (item.getString("type") == "health") {
                val metric = HealthMetric.valueOf(item.getJSONObject("payload").getString("metric"))
                if (!HealthSync.isAuthorizedToSend(context, metric)) {
                    Vault.remove(context, item)
                    continue
                }
            }
            val response = try {
                api.call("sync", JSONObject().put("items", JSONArray().put(item)))
            } catch (error: ApiFailure) {
                if (error.status !in listOf(400, 413, 422)) throw error
                failure = error
                continue
            }
            val accepted = response.getJSONArray("accepted")
            if (accepted.length() == 1 && accepted.getString(0) == item.getString("id")) {
                delivered.add(item)
            }
        }
        val snapshot = api.call("snapshot")
        require(snapshot.getString("serverId") == profile.getString("serverId"))
        require(snapshot.getString("userId") == profile.getString("userId"))
        saveSnapshot(context, api, snapshot)
        delivered.forEach { Vault.remove(context, it) }
        Reminders.schedule(context)
        failure?.let { throw it }
    }
}

class SyncJob : JobService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onStartJob(params: JobParameters): Boolean {
        scope.launch {
            val retry = try {
                Sync.refresh(
                    applicationContext,
                    HealthSync.isBackgroundCollectionAllowed(applicationContext),
                )
                false
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                android.util.Log.w("MikaSync", "Sync failed: " + error.javaClass.simpleName)
                error !is ApiFailure || error.status >= 500
            }
            jobFinished(params, retry)
        }
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        scope.coroutineContext[kotlinx.coroutines.Job]?.children?.forEach { it.cancel() }
        return true
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }
}
