package cz.mika.mobile

import android.os.Bundle
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.health.connect.client.HealthConnectClient
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.DayOfWeek
import java.time.temporal.ChronoUnit
import java.time.temporal.TemporalAdjusters

class HealthActivity : ComponentActivity() {
    private val design by lazy { MikaTheme(this) }
    private lateinit var privacy: HealthPrivacySettings
    private lateinit var repository: HealthConnectRepository
    private lateinit var content: LinearLayout
    private lateinit var status: TextView
    private lateinit var summaryContainer: LinearLayout

    private val permissionsLauncher = registerForActivityResult(
        healthPermissionContract(),
    ) {
        refresh()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        privacy = HealthPrivacySettings(this)
        repository = HealthConnectRepository(this)

        content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            spaceChildren()
            design.panel(this)
            setPadding(dp(20), dp(20), dp(20), dp(20))
        }
        status = TextView(this)
        summaryContainer = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }

        content.addView(TextView(this).apply { text = "Zdraví a hodinky" })
        content.addView(status)
        content.addView(
            createHealthSettingsView(
                this,
                privacy,
                onManagePermissions = {
                    val metrics = privacy.locallyEnabledMetrics().ifEmpty {
                        HealthMetric.values().toSet()
                    }
                    requestHealthPermissions(this, permissionsLauncher, repository, metrics)
                },
                onStepGoalSaved = { refresh() },
            ),
        )
        content.addView(summaryContainer)
        design.window(this)
        design.style(content)
        (content.getChildAt(0) as TextView).textSize = 22f
        status.setTextColor(design.color("muted"))
        setContentView(ScrollView(this).apply {
            setBackgroundColor(design.color("bg"))
            setOnApplyWindowInsetsListener { view, insets ->
                val bars = androidx.core.view.WindowInsetsCompat.toWindowInsetsCompat(insets, view)
                    .getInsets(androidx.core.view.WindowInsetsCompat.Type.systemBars())
                view.setPadding(bars.left + dp(12), bars.top + dp(12), bars.right + dp(12), bars.bottom)
                insets
            }
            addView(content, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        })
        refresh()
    }

    private fun refresh() {
        val availability = repository.sdkAvailability()
        val providerStatus = when (availability) {
            HealthConnectClient.SDK_AVAILABLE -> "Health Connect je dostupný."
            HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED ->
                "Health Connect vyžaduje instalaci nebo aktualizaci. Souhrn zatím není k dispozici."
            else -> "Health Connect není na tomto zařízení dostupný. Souhrn zatím není k dispozici."
        }
        val backgroundStatus = if (privacy.isBackgroundReadEnabled()) {
            if (HealthSync.isBackgroundCollectionAllowed(this)) {
                " Čtení na pozadí je povoleno."
            } else {
                " Pro čtení na pozadí povolte systémové oprávnění Health Connect."
            }
        } else {
            " Čtení na pozadí je vypnuté."
        }
        status.text = providerStatus + backgroundStatus
        summaryContainer.removeAllViews()
        if (availability != HealthConnectClient.SDK_AVAILABLE) return

        summaryContainer.addView(TextView(this).apply { text = "Načítám místní souhrn…" })
        design.style(summaryContainer)
        lifecycleScope.launch {
            val today = LocalDate.now()
            val summary = runCatching { HealthSync.readDaily(this@HealthActivity, today) }.getOrNull()
            summaryContainer.removeAllViews()
            if (summary == null) {
                summaryContainer.addView(TextView(this@HealthActivity).apply {
                    text = "Souhrn se nepodařilo načíst. Zkontrolujte oprávnění Health Connect."
                })
            } else {
                summaryContainer.addView(
                    createHealthSummaryView(this@HealthActivity, summary, privacy.stepGoal()),
                )
                val weekStart = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
                val daysElapsed = ChronoUnit.DAYS.between(weekStart, today).toInt() + 1
                val firstDate = weekStart.minusWeeks(1)
                val weekDays = runCatching {
                    (0 until daysElapsed * 2).map { offset ->
                        HealthSync.readDaily(this@HealthActivity, firstDate.plusDays(offset.toLong()))
                    }
                }.getOrNull()
                if (weekDays != null) {
                    summaryContainer.addView(
                        createHealthWeeklyComparisonView(
                            this@HealthActivity,
                            currentDays = weekDays.drop(daysElapsed),
                            previousDays = weekDays.take(daysElapsed),
                        ),
                    )
                }
            }
            design.style(summaryContainer)
        }
    }
}
