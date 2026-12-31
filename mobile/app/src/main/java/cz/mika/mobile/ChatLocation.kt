package cz.mika.mobile

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.location.LocationManager
import android.os.Build
import android.os.CancellationSignal
import android.os.SystemClock
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.edit
import androidx.core.location.LocationManagerCompat
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import kotlin.coroutines.resume

class ChatLocation(private val activity: ComponentActivity) {
    private val permission = Manifest.permission.ACCESS_COARSE_LOCATION
    private val preferences by lazy { activity.getSharedPreferences("chat_location", 0) }
    private var decision: CompletableDeferred<Boolean>? = null
    private val request = activity.registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        decision?.complete(granted)
        decision = null
    }

    private suspend fun allowed(): Boolean {
        if (activity.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED) return true
        if (preferences.getBoolean("asked", false)) return false
        val result = CompletableDeferred<Boolean>()
        decision = result
        preferences.edit { putBoolean("asked", true) }
        request.launch(permission)
        return result.await()
    }

    suspend fun attachTo(body: JSONObject) {
        val manager = activity.getSystemService(LocationManager::class.java) ?: return
        if (!manager.isLocationEnabled || !allowed()) return
        // An explicit null means location is allowed but there is no fresh fix.
        body.put("coordinates", current(manager) ?: JSONObject.NULL)
    }

    @SuppressLint("MissingPermission")
    private suspend fun current(manager: LocationManager): JSONObject? {
        val provider = when {
            Build.VERSION.SDK_INT >= 31 && manager.isProviderEnabled(LocationManager.FUSED_PROVIDER) ->
                LocationManager.FUSED_PROVIDER
            manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER) -> LocationManager.NETWORK_PROVIDER
            else -> LocationManager.PASSIVE_PROVIDER
        }
        return try {
            withTimeoutOrNull(3500L) {
                suspendCancellableCoroutine { continuation ->
                    val cancellation = CancellationSignal()
                    continuation.invokeOnCancellation { cancellation.cancel() }
                    LocationManagerCompat.getCurrentLocation(
                        manager, provider, cancellation, activity.mainExecutor
                    ) { fix ->
                        val age = fix?.let { SystemClock.elapsedRealtimeNanos() - it.elapsedRealtimeNanos }
                        if (fix == null || age == null || age !in 0L..120_000_000_000L) {
                            continuation.resume(null)
                        } else {
                            continuation.resume(JSONObject()
                                .put("latitude", fix.latitude)
                                .put("longitude", fix.longitude)
                                .put("accuracy", fix.accuracy))
                        }
                    }
                }
            }
        } catch (_: SecurityException) {
            // Permission may have been revoked while the request was in flight.
            null
        } catch (_: IllegalArgumentException) {
            // Some devices do not expose a compatible location provider.
            null
        }
    }
}
