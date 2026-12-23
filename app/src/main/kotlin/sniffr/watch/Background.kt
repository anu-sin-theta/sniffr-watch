package sniffr.watch

import android.app.Application
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.text.Spanned
import android.text.style.URLSpan
import java.util.concurrent.Executors

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel("danger", "Scam links", NotificationManager.IMPORTANCE_HIGH).apply { description = "When a message has a link that is likely a scam" })
        nm.createNotificationChannel(NotificationChannel("caution", "Suspicious links", NotificationManager.IMPORTANCE_DEFAULT).apply { description = "When a link looks odd, but we are less sure" })
        SyncJob.schedule(this)
    }
}

/** Gets the newest list and models every 6 hours, when there is internet. */
class SyncJob : JobService() {
    override fun onStartJob(p: JobParameters): Boolean {
        Thread {
            val ok = runCatching { Store.get(this).sync() }.isSuccess
            jobFinished(p, !ok)
        }.start()
        return true
    }
    override fun onStopJob(p: JobParameters) = true

    companion object {
        fun schedule(c: Context) {
            val js = c.getSystemService(JobScheduler::class.java)
            if (js.getPendingJob(1) != null) return
            js.schedule(JobInfo.Builder(1, ComponentName(c, SyncJob::class.java)).setPeriodic(6 * 3600_000L).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).build())
        }
    }
}

/** Reads new notifications, looks for links, and checks them on the phone. Message text is dropped right after. */
class Guard : NotificationListenerService() {
    private val work = Executors.newSingleThreadExecutor()
    private val seen = object : LinkedHashMap<String, Long>() { override fun removeEldestEntry(e: Map.Entry<String, Long>) = size > 200 }

    override fun onListenerConnected() { live = this }
    override fun onListenerDisconnected() { live = null }
    override fun onDestroy() { live = null; work.shutdown(); super.onDestroy() }

    override fun onNotificationPosted(s: StatusBarNotification) {
        if (s.packageName == packageName || s.isOngoing || !Store.get(this).prefs.getBoolean("guard", true)) return
        work.execute { runCatching { look(s) } }
    }

    private fun look(s: StatusBarNotification) {
        val store = Store.get(this)
        val links = texts(s.notification.extras).flatMap { t ->
            // Some apps hide the address behind a word, so look at those too.
            val hidden = (t as? Spanned)?.getSpans(0, t.length, URLSpan::class.java)?.map { it.url }.orEmpty()
            Links.find((listOf(t.toString()) + hidden).joinToString(" \n "), store.psl)
        }.distinctBy { it.host }
        if (links.isEmpty()) return
        val now = System.currentTimeMillis()
        val fresh = links.filter { l -> val k = s.packageName + l.host; (now - (seen[k] ?: 0) > 10 * 60_000L).also { if (it) seen[k] = now } }
        if (fresh.isEmpty()) return
        store.countLinks(fresh.size)
        val worst = fresh.map(store::check).filter { it.level >= Level.CAUTION }.maxByOrNull { it.level } ?: return
        if (worst.level == Level.CAUTION && !store.prefs.getBoolean("cautionAlerts", true)) return
        val app = runCatching { packageManager.getApplicationLabel(packageManager.getApplicationInfo(s.packageName, 0)).toString() }.getOrDefault("An app")
        store.addAlert(Store.Alert(now, app, worst.host, worst.level, worst.reasons))
        warn(worst, app, s.key)
    }

    @Suppress("DEPRECATION")
    private fun texts(x: Bundle): List<CharSequence> = buildList {
        for (k in listOf(Notification.EXTRA_TITLE, Notification.EXTRA_TEXT, Notification.EXTRA_BIG_TEXT, Notification.EXTRA_SUB_TEXT, Notification.EXTRA_SUMMARY_TEXT)) x.getCharSequence(k)?.let(::add)
        x.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)?.let { addAll(it.filterNotNull()) }
        x.getParcelableArray(Notification.EXTRA_MESSAGES)?.forEach { m -> (m as? Bundle)?.getCharSequence("text")?.let(::add) }
    }.distinct()

    private fun warn(v: Verdict, app: String, key: String) {
        val bad = v.level == Level.DANGER
        val id = (key + v.host).hashCode()
        val open = PendingIntent.getActivity(this, id, Intent(this, MainActivity::class.java).setAction("alert").putExtra("url", v.url), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val remove = PendingIntent.getBroadcast(this, id, Intent(this, RemoveReceiver::class.java).putExtra("key", key).putExtra("id", id), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val text = "${v.host}\n${v.reasons.firstOrNull().orEmpty()}\n${if (bad) "Don’t open it, and don’t reply." else "Check who sent it before you open it."}"
        val n = Notification.Builder(this, if (bad) "danger" else "caution")
            .setSmallIcon(R.drawable.ic_dog_small).setColor(getColor(R.color.purple))
            .setContentTitle(if (bad) "Likely scam link in $app" else "Suspicious link in $app")
            .setContentText(v.host).setStyle(Notification.BigTextStyle().bigText(text))
            .setContentIntent(open).setAutoCancel(true).setCategory(Notification.CATEGORY_STATUS)
            .addAction(Notification.Action.Builder(Icon.createWithResource(this, R.drawable.ic_dog_small), "See why", open).build())
            .addAction(Notification.Action.Builder(Icon.createWithResource(this, R.drawable.ic_dog_small), "Remove that message alert", remove).build())
            .build()
        runCatching { getSystemService(NotificationManager::class.java).notify(id, n) } // they may have turned our alerts off
    }

    companion object { @Volatile var live: Guard? = null }
}

/** Clears the scam message's own notification, so nobody taps it by habit. The message stays in its app. */
class RemoveReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        i.getStringExtra("key")?.let { Guard.live?.cancelNotification(it) }
        c.getSystemService(NotificationManager::class.java).cancel(i.getIntExtra("id", 0))
    }
}
