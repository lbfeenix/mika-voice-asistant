package cz.mika.mobile

import android.content.Context
import android.content.pm.PackageManager
import android.text.InputType
import android.util.Base64
import android.view.View
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.result.ActivityResultLauncher
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import org.json.JSONObject
import java.security.MessageDigest
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

enum class HealthMetric(val label: String) {
    STEPS("Kroky"),
    DISTANCE("Vzdálenost"),
    SLEEP("Spánek"),
    EXERCISE("Tréninky");

    fun permission(): String = when (this) {
        STEPS -> HealthPermission.getReadPermission(StepsRecord::class)
        DISTANCE -> HealthPermission.getReadPermission(DistanceRecord::class)
        SLEEP -> HealthPermission.getReadPermission(SleepSessionRecord::class)
        EXERCISE -> HealthPermission.getReadPermission(ExerciseSessionRecord::class)
    }
}

data class HealthMetricValue<T>(
    val value: T?,
    val source: String?,
    val updatedAt: Instant?,
    val accessible: Boolean = true,
)

data class HealthDailySummary(
    val date: LocalDate,
    val steps: HealthMetricValue<Long>,
    val distanceMeters: HealthMetricValue<Double>,
    val sleepMinutes: HealthMetricValue<Long>,
    val sleepWakeTime: Instant?,
    val workouts: HealthMetricValue<List<HealthWorkout>>,
)

data class HealthWorkout(
    val start: Instant,
    val end: Instant,
    val exerciseType: Int,
    val source: String,
)

data class HealthWeekStats(
    val averageSteps: Long?,
    val averageSleepMinutes: Long?,
    val workoutCount: Int?,
    val workoutMinutes: Long?,
)

fun summarizeHealthWeek(days: List<HealthDailySummary>): HealthWeekStats {
    val stepValues = days.mapNotNull { it.steps.value }
    val sleepValues = days.mapNotNull { it.sleepMinutes.value }
    val workouts = days.filter { it.workouts.accessible }.flatMap { it.workouts.value.orEmpty() }
    val workoutsAccessible = days.any { it.workouts.accessible }
    return HealthWeekStats(
        averageSteps = stepValues.takeIf { it.isNotEmpty() }?.average()?.toLong(),
        averageSleepMinutes = sleepValues.takeIf { it.isNotEmpty() }?.average()?.toLong(),
        workoutCount = if (workoutsAccessible) workouts.size else null,
        workoutMinutes = if (workoutsAccessible) {
            workouts.sumOf { java.time.Duration.between(it.start, it.end).toMinutes() }
        } else {
            null
        },
    )
}

fun weeklyComparisonText(label: String, current: Long?, previous: Long?, unit: String): String {
    val currentValue = current?.let { "$it $unit" } ?: "nedostatek dat"
    val previousValue = previous?.let { "$it $unit" } ?: "nedostatek dat"
    val difference = if (current != null && previous != null) {
        val delta = current - previous
        " (${if (delta > 0) "+" else ""}$delta $unit)"
    } else {
        ""
    }
    return "$label: $currentValue; minulý týden $previousValue$difference"
}

/** Local, consent-gated Health Connect access. This class never sends data over the network. */
class HealthConnectRepository(context: Context) {
    private val appContext = context.applicationContext
    private val client = HealthConnectClient.getOrCreate(appContext)

    fun sdkAvailability(): Int = HealthConnectClient.getSdkStatus(appContext)

    fun requiredPermissions(
        metrics: Set<HealthMetric>,
        includeBackgroundRead: Boolean = false,
    ): Set<String> = buildSet {
        addAll(metrics.map(HealthMetric::permission))
        if (includeBackgroundRead) add(HEALTH_BACKGROUND_READ_PERMISSION)
    }

    suspend fun grantedPermissions(): Set<String> = client.permissionController.getGrantedPermissions()

    suspend fun readDaily(date: LocalDate, allowedMetrics: Set<HealthMetric>): HealthDailySummary {
        val granted = grantedPermissions()
        val readable = allowedMetrics.filterTo(mutableSetOf()) { it.permission() in granted }
        val zone = ZoneId.systemDefault()
        val start = date.atStartOfDay(zone).toInstant()
        val end = date.plusDays(1).atStartOfDay(zone).toInstant()
        val range = TimeRangeFilter.between(start, end)

        val stepsAggregate = if (HealthMetric.STEPS in readable) {
            client.aggregate(
                AggregateRequest(
                    metrics = setOf(StepsRecord.COUNT_TOTAL),
                    timeRangeFilter = range,
                ),
            )
        } else {
            null
        }
        val distanceAggregate = if (HealthMetric.DISTANCE in readable) {
            client.aggregate(
                AggregateRequest(
                    metrics = setOf(DistanceRecord.DISTANCE_TOTAL),
                    timeRangeFilter = range,
                ),
            )
        } else {
            null
        }

        val sleepRecords = if (HealthMetric.SLEEP in readable) {
            client.readRecords(ReadRecordsRequest(SleepSessionRecord::class, range)).records
        } else {
            emptyList()
        }
        val exerciseRecords = if (HealthMetric.EXERCISE in readable) {
            client.readRecords(ReadRecordsRequest(ExerciseSessionRecord::class, range)).records
        } else {
            emptyList()
        }

        val sleepAggregate = if (HealthMetric.SLEEP in readable) {
            client.aggregate(
                AggregateRequest(
                    metrics = setOf(SleepSessionRecord.SLEEP_DURATION_TOTAL),
                    timeRangeFilter = range,
                )
            )
        } else {
            null
        }
        val sleepDuration = sleepAggregate?.get(SleepSessionRecord.SLEEP_DURATION_TOTAL)?.toMinutes()
        val latestSleep = sleepRecords.filter { !it.endTime.isAfter(end) }
            .maxByOrNull(SleepSessionRecord::endTime)
        val sleepSource = sleepRecords.maxByOrNull { it.metadata.lastModifiedTime }
        val stepSource = stepsAggregate?.dataOrigins?.joinToString(", ") { it.packageName }
        val distanceSource = distanceAggregate?.dataOrigins?.joinToString(", ") { it.packageName }
        val latestExercise = exerciseRecords.maxByOrNull { it.metadata.lastModifiedTime }

        return HealthDailySummary(
            date = date,
            steps = HealthMetricValue(
                value = stepsAggregate?.get(StepsRecord.COUNT_TOTAL),
                source = if (HealthMetric.STEPS in readable) stepSource else null,
                updatedAt = null,
                accessible = HealthMetric.STEPS in readable,
            ),
            distanceMeters = HealthMetricValue(
                value = distanceAggregate?.get(DistanceRecord.DISTANCE_TOTAL)?.inMeters,
                source = if (HealthMetric.DISTANCE in readable) distanceSource else null,
                updatedAt = null,
                accessible = HealthMetric.DISTANCE in readable,
            ),
            sleepMinutes = HealthMetricValue(
                value = if (HealthMetric.SLEEP in readable && sleepRecords.isNotEmpty()) {
                    sleepDuration
                } else {
                    null
                },
                source = sleepAggregate?.dataOrigins?.joinToString(", ") { it.packageName }
                    ?: sleepSource?.metadata?.dataOrigin?.packageName,
                updatedAt = sleepSource?.metadata?.lastModifiedTime,
                accessible = HealthMetric.SLEEP in readable,
            ),
            sleepWakeTime = latestSleep?.endTime,
            workouts = HealthMetricValue(
                value = if (HealthMetric.EXERCISE in readable) {
                    exerciseRecords.map {
                        HealthWorkout(
                            start = it.startTime,
                            end = it.endTime,
                            exerciseType = it.exerciseType,
                            source = it.metadata.dataOrigin.packageName,
                        )
                    }
                } else {
                    null
                },
                source = latestExercise?.metadata?.dataOrigin?.packageName,
                updatedAt = latestExercise?.metadata?.lastModifiedTime,
                accessible = HealthMetric.EXERCISE in readable,
            ),
        )
    }
}

const val HEALTH_BACKGROUND_READ_PERMISSION =
    "android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND"

/** Explicit local-read and PC-sharing choices. Both are off until the user opts in. */
class HealthPrivacySettings(context: Context) {
    private val preferences = context.applicationContext
        .getSharedPreferences("health_connect_privacy", Context.MODE_PRIVATE)

    fun locallyEnabledMetrics(): Set<HealthMetric> = HealthMetric.values().filterTo(mutableSetOf()) {
        preferences.getBoolean("local_${it.name.lowercase()}", false)
    }

    fun pcSharingEnabledMetrics(): Set<HealthMetric> = HealthMetric.values().filterTo(mutableSetOf()) {
        preferences.getBoolean("pc_${it.name.lowercase()}", false)
    }

    fun isBackgroundReadEnabled(): Boolean = preferences.getBoolean("background_read", false)

    fun setBackgroundReadEnabled(enabled: Boolean) {
        preferences.edit().putBoolean("background_read", enabled).apply()
    }

    fun stepGoal(): Long = preferences.getLong("step_goal", DEFAULT_STEP_GOAL)

    fun setStepGoal(goal: Long): Boolean {
        if (goal <= 0) return false
        preferences.edit().putLong("step_goal", goal).apply()
        return true
    }

    fun setLocalReadEnabled(metric: HealthMetric, enabled: Boolean) {
        preferences.edit().putBoolean("local_${metric.name.lowercase()}", enabled).apply()
        if (!enabled) setPcSharingEnabled(metric, false)
    }

    fun setPcSharingEnabled(metric: HealthMetric, enabled: Boolean) {
        preferences.edit().putBoolean("pc_${metric.name.lowercase()}", enabled).apply()
    }

    fun revokeAll() {
        preferences.edit().apply {
            HealthMetric.values().forEach { metric ->
                remove("local_${metric.name.lowercase()}")
                remove("pc_${metric.name.lowercase()}")
            }
            remove("online_sharing")
            remove("background_read")
        }.apply()
    }
}

/** Builds privacy controls without requiring a particular Activity or UI toolkit. */
fun createHealthSettingsView(
    context: Context,
    privacy: HealthPrivacySettings,
    onManagePermissions: () -> Unit,
    onStepGoalSaved: () -> Unit = {},
): View = LinearLayout(context).apply {
    orientation = LinearLayout.VERTICAL
    val intro = TextView(context).apply {
        text = "Údaje se zpracovávají místně. Každý typ údajů povolte samostatně."
    }
    addView(intro)
    addView(TextView(context).apply { setText(R.string.watch_sharing_hint) })

    val goalInput = EditText(context).apply {
        inputType = InputType.TYPE_CLASS_NUMBER
        hint = "Denní cíl kroků"
        setText(privacy.stepGoal().toString())
    }
    addView(TextView(context).apply { text = "Vlastní denní cíl kroků" })
    addView(goalInput)
    addView(Button(context).apply {
        text = "Uložit cíl"
        setOnClickListener {
            val goal = goalInput.text.toString().toLongOrNull()
            if (goal != null && privacy.setStepGoal(goal)) {
                goalInput.error = null
                onStepGoalSaved()
            } else {
                goalInput.error = "Zadejte kladný počet kroků"
            }
        }
    })

    val metricCheckboxes = mutableListOf<Pair<CheckBox, CheckBox>>()
    HealthMetric.values().forEach { metric ->
        val local = CheckBox(context).apply {
            text = "Číst ${metric.label} z Health Connect"
            isChecked = metric in privacy.locallyEnabledMetrics()
        }
        val share = CheckBox(context).apply {
            text = "Předávat ${metric.label.lowercase()} na PC"
            isChecked = metric in privacy.pcSharingEnabledMetrics()
            isEnabled = metric in privacy.locallyEnabledMetrics()
            setOnCheckedChangeListener { _, checked -> privacy.setPcSharingEnabled(metric, checked) }
        }
        local.setOnCheckedChangeListener { _, checked ->
            privacy.setLocalReadEnabled(metric, checked)
            share.isEnabled = checked
            if (!checked) share.isChecked = false
        }
        metricCheckboxes.add(local to share)
        addView(local)
        addView(share)
    }

    val backgroundRead = CheckBox(context).apply {
        text = "Povolit čtení zdravotních údajů na pozadí"
        isChecked = privacy.isBackgroundReadEnabled()
        setOnCheckedChangeListener { _, checked -> privacy.setBackgroundReadEnabled(checked) }
    }
    addView(backgroundRead)
    addView(Button(context).apply {
        text = "Spravovat oprávnění Health Connect"
        setOnClickListener { onManagePermissions() }
    })
    addView(Button(context).apply {
        text = "Odvolat souhlasy a vymazat volby"
        setOnClickListener {
            privacy.revokeAll()
            backgroundRead.isChecked = false
            metricCheckboxes.forEach { (local, share) ->
                local.isChecked = false
                share.isChecked = false
                share.isEnabled = false
            }
        }
    })
}

/** Renders nullable values distinctly from an actual zero. */
const val DEFAULT_STEP_GOAL = 10000L

fun stepGoalProgress(steps: Long, goal: Long): Int {
    if (goal <= 0) return 0
    return ((steps.coerceAtLeast(0) * 100.0 / goal).toInt()).coerceAtMost(100)
}

fun createHealthSummaryView(
    context: Context,
    summary: HealthDailySummary,
    stepGoal: Long = DEFAULT_STEP_GOAL,
): View =
    LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        addView(TextView(context).apply { text = "Zdraví · ${summary.date}" })
        addMetric(
            "Kroky",
            summary.steps.value?.toString(),
            summary.steps.source,
            summary.steps.updatedAt,
            summary.steps.accessible,
        )
        if (summary.steps.value != null) {
            addView(TextView(context).apply {
                val remaining = (stepGoal - summary.steps.value).coerceAtLeast(0)
                text = "Cíl $stepGoal kroků: ${stepGoalProgress(summary.steps.value, stepGoal)} %; " +
                    "zbývá $remaining"
            })
        }
        addMetric(
            "Vzdálenost",
            summary.distanceMeters.value?.let { "%.2f km".format(it / 1000.0) },
            summary.distanceMeters.source,
            summary.distanceMeters.updatedAt,
            summary.distanceMeters.accessible,
        )
        addMetric(
            "Spánek",
            summary.sleepMinutes.value?.let { "${it / 60} h ${it % 60} min" },
            summary.sleepMinutes.source,
            summary.sleepMinutes.updatedAt,
            summary.sleepMinutes.accessible,
        )
        addView(TextView(context).apply {
            val wakeTime = summary.sleepWakeTime?.atZone(ZoneId.systemDefault())
                ?.toLocalTime()?.toString()?.take(5)
            val wakeTimeValue = wakeTime ?: if (summary.sleepMinutes.accessible) {
                "Žádný dostupný záznam"
            } else {
                "Čtení není povoleno"
            }
            text = "Čas probuzení: $wakeTimeValue"
        })
        addMetric(
            "Tréninky",
            summary.workouts.value?.let { sessions ->
                val minutes = sessions.sumOf {
                    java.time.Duration.between(it.start, it.end).toMinutes()
                }
                "${sessions.size}; $minutes min"
            },
            summary.workouts.source,
            summary.workouts.updatedAt,
            summary.workouts.accessible,
        )
    }

fun createHealthWeeklyComparisonView(
    context: Context,
    currentDays: List<HealthDailySummary>,
    previousDays: List<HealthDailySummary>,
): View = LinearLayout(context).apply {
    orientation = LinearLayout.VERTICAL
    val current = summarizeHealthWeek(currentDays)
    val previous = summarizeHealthWeek(previousDays)
    addView(TextView(context).apply { text = "Tento týden a stejné dny minulého týdne" })
    addView(TextView(context).apply {
        text = weeklyComparisonText("Průměr kroků za den", current.averageSteps, previous.averageSteps, "kroků")
    })
    addView(TextView(context).apply {
        text = weeklyComparisonText(
            "Průměrný spánek",
            current.averageSleepMinutes,
            previous.averageSleepMinutes,
            "min",
        )
    })
    addView(TextView(context).apply {
        text = weeklyComparisonText("Tréninky", current.workoutCount?.toLong(), previous.workoutCount?.toLong(), "×")
    })
    addView(TextView(context).apply {
        text = weeklyComparisonText(
            "Délka tréninků",
            current.workoutMinutes,
            previous.workoutMinutes,
            "min",
        )
    })
}

private fun LinearLayout.addMetric(
    label: String,
    value: String?,
    source: String?,
    updatedAt: Instant?,
    accessible: Boolean,
) {
    val state = value ?: if (accessible) "Žádný dostupný záznam" else "Čtení není povoleno"
    val metadata = listOfNotNull(source, updatedAt?.toString()).joinToString(" · ")
    addView(TextView(context).apply {
        text = if (metadata.isEmpty()) "$label: $state" else "$label: $state\n$metadata"
    })
}

/** Creates the Health Connect permission launcher contract for an Activity. */
fun healthPermissionContract() =
    androidx.health.connect.client.PermissionController.createRequestPermissionResultContract()

fun requestHealthPermissions(
    context: Context,
    launcher: ActivityResultLauncher<Set<String>>,
    repository: HealthConnectRepository,
    metrics: Set<HealthMetric>,
) {
    val privacy = HealthPrivacySettings(context)
    launcher.launch(repository.requiredPermissions(metrics, privacy.isBackgroundReadEnabled()))
}

/** Shared authorization boundary for foreground UI and background delivery workers. */
object HealthSync {
    fun isBackgroundCollectionAllowed(context: Context): Boolean =
        isBackgroundReadPermitted(
            HealthPrivacySettings(context).isBackgroundReadEnabled(),
            context.checkSelfPermission(HEALTH_BACKGROUND_READ_PERMISSION) ==
                PackageManager.PERMISSION_GRANTED,
        )

    suspend fun readableMetrics(context: Context): Set<HealthMetric> {
        val privacy = HealthPrivacySettings(context)
        val repository = HealthConnectRepository(context)
        if (repository.sdkAvailability() != HealthConnectClient.SDK_AVAILABLE) return emptySet()

        val granted = repository.grantedPermissions()
        return privacy.locallyEnabledMetrics().filterTo(mutableSetOf()) {
            it.permission() in granted
        }
    }

    suspend fun isAuthorizedToSend(context: Context, metric: HealthMetric): Boolean {
        val privacy = HealthPrivacySettings(context)
        return isSendPermitted(metric, readableMetrics(context), privacy.pcSharingEnabledMetrics())
    }

    suspend fun readDaily(context: Context, date: LocalDate): HealthDailySummary {
        val repository = HealthConnectRepository(context)
        if (repository.sdkAvailability() != HealthConnectClient.SDK_AVAILABLE) {
            return HealthDailySummary(
                date,
                HealthMetricValue(null, null, null, accessible = false),
                HealthMetricValue(null, null, null, accessible = false),
                HealthMetricValue(null, null, null, accessible = false),
                null,
                HealthMetricValue(null, null, null, accessible = false),
            )
        }
        return repository.readDaily(date, readableMetrics(context))
    }

    /** Enqueues changed per-metric daily summaries, scanning recent days for delayed records. */
    suspend fun collect(context: Context, enqueue: (JSONObject) -> Unit) {
        val privacy = HealthPrivacySettings(context)
        val readable = readableMetrics(context)
        val allowedToSend = readable.intersect(privacy.pcSharingEnabledMetrics())
        if (allowedToSend.isEmpty()) return

        val preferences = context.applicationContext
            .getSharedPreferences("health_connect_sync", Context.MODE_PRIVATE)
        val today = LocalDate.now()
        for (daysAgo in 13 downTo 0) {
            val date = today.minusDays(daysAgo.toLong())
            val summary = readDaily(context, date)
            for (metric in HealthMetric.values()) {
                if (metric !in allowedToSend) continue
                val payload = summary.toPayload(metric) ?: continue
                val digest = payload.stableDigest()
                val key = "${metric.name}_${date}"
                if (preferences.getString(key, null) == digest) continue

                enqueue(payload)
                preferences.edit().putString(key, digest).apply()
            }
        }
    }
}

fun isBackgroundReadPermitted(userConsent: Boolean, systemPermissionGranted: Boolean): Boolean =
    userConsent && systemPermissionGranted

fun isSendPermitted(
    metric: HealthMetric,
    readableMetrics: Set<HealthMetric>,
    pcSharingMetrics: Set<HealthMetric>,
): Boolean = metric in readableMetrics && metric in pcSharingMetrics

private fun HealthDailySummary.toPayload(metric: HealthMetric): JSONObject? {
    val value = when (metric) {
        HealthMetric.STEPS -> steps.value
        HealthMetric.DISTANCE -> distanceMeters.value
        HealthMetric.SLEEP -> sleepMinutes.value
        HealthMetric.EXERCISE -> workouts.value?.size
    } ?: return null
    return JSONObject()
        .put("metric", metric.name)
        .put("date", date.toString())
        .put("value", value)
}

private fun JSONObject.stableDigest(): String {
    val bytes = MessageDigest.getInstance("SHA-256").digest(toString().toByteArray(Charsets.UTF_8))
    return Base64.encodeToString(bytes, Base64.NO_WRAP)
}
