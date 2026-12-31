package cz.mika.mobile

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import org.json.JSONObject
import java.time.Instant

fun reminder(id: String, title: String, due: Instant, done: Boolean = false): JSONObject =
    JSONObject().put("id", id).put("title", title).put("dueAt", due.toString())
        .put("status", if (done) "done" else "pending")

fun mergeReminders(snapshot: JSONObject, queued: List<JSONObject>): List<JSONObject> {
    val items = linkedMapOf<String, JSONObject>()
    snapshot.optJSONArray("reminders")?.objects()?.forEach { row ->
        if (row.optString("status") == "pending") {
            val id = row.getString("id")
            items[id] = reminder(id, row.optString("title", row.optString("text")),
                Instant.parse(row.getString("dueAt")))
        }
    }
    queued.filter { it.getString("type") == "reminder" }.forEach { item ->
        val payload = item.getJSONObject("payload")
        items[payload.getString("id")] = payload
    }
    return items.values.filter { it.optString("status") == "pending" }
        .sortedBy { Instant.parse(it.getString("dueAt")) }
}

object Reminders {
    private const val channel = "reminders"

    fun all(context: Context) = mergeReminders(Vault.read(context, "snapshot"), Vault.pending(context))

    fun change(context: Context, item: JSONObject) {
        Vault.enqueue(context, "reminder", item)
        context.getSystemService(NotificationManager::class.java).cancel(item.getString("id"), 1)
        schedule(context)
        Sync.schedule(context)
    }

    @Synchronized
    fun schedule(context: Context) {
        val alarm = context.getSystemService(AlarmManager::class.java)
        val wake = PendingIntent.getBroadcast(context, 0,
            Intent(context, ReminderReceiver::class.java), PendingIntent.FLAG_IMMUTABLE)
        alarm.cancel(wake)
        val history = Vault.read(context, "delivered")
        val now = Instant.now()
        for (item in all(context)) {
            val id = item.getString("id")
            val due = Instant.parse(item.getString("dueAt"))
            if (due.isAfter(now)) {
                alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, due.toEpochMilli(), wake)
                break
            }
            if (history.optString(id) == due.toString()) continue
            if (notify(context, id, item.getString("title"))) history.put(id, due.toString())
        }
        Vault.save(context, "delivered", history)
    }

    private fun notify(context: Context, id: String, title: String): Boolean {
        val manager = context.getSystemService(NotificationManager::class.java)
        if (!manager.areNotificationsEnabled()) return false
        manager.createNotificationChannel(NotificationChannel(
            channel, context.getString(R.string.channel), NotificationManager.IMPORTANCE_HIGH
        ))
        fun pending(action: String, open: Boolean = false): PendingIntent {
            val target = if (open) MainActivity::class.java else ReminderReceiver::class.java
            val intent = Intent(context, target).setAction(action)
                .setData(Uri.Builder().scheme("mika").authority("reminder").appendPath(id).build())
            val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
            return if (open) PendingIntent.getActivity(context, 0, intent, flags)
            else PendingIntent.getBroadcast(context, 0, intent, flags)
        }
        val notification = Notification.Builder(context, channel)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Mika").setContentText(title)
            .setContentIntent(pending("reply", true))
            .setVisibility(Notification.VISIBILITY_PRIVATE)
        fun action(label: Int, name: String, open: Boolean = false) {
            notification.addAction(Notification.Action.Builder(null, context.getString(label),
                pending(name, open)).build())
        }
        action(R.string.done, "done")
        action(R.string.later, "later")
        action(R.string.read, "read", true)
        manager.notify(id, 1, notification.build())
        return true
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val result = goAsync()
        Thread {
            try {
                val id = intent.data?.lastPathSegment
                val item = id?.let { Reminders.all(context).find { it.getString("id") == id } }
                if (item != null && intent.action in listOf("done", "later")) {
                    Reminders.change(context, reminder(item.getString("id"), item.getString("title"),
                        Instant.now().plusSeconds(600), intent.action == "done"))
                } else {
                    Reminders.schedule(context)
                }
            } finally {
                result.finish()
            }
        }.start()
    }
}
