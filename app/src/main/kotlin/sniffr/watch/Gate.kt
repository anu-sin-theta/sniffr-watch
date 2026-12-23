package sniffr.watch

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.app.role.RoleManager
import android.os.Build
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

object Browser {
    /** Opens a link in the person's real browser, never back in this app. */
    fun open(c: Context, url: String): Boolean {
        if (!url.startsWith("http", true)) return false
        val all = c.packageManager.queryIntentActivities(Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com")).addCategory(Intent.CATEGORY_BROWSABLE), PackageManager.MATCH_ALL).map { it.activityInfo.packageName }.filter { it != c.packageName }.distinct()
        val saved = Store.get(c).prefs.getString("browser", null)
        val pick = saved.takeIf { it in all } ?: all.firstOrNull() ?: return false
        return runCatching { c.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE).setPackage(pick).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess
    }
    /** Remembers which browser they used before we take over that spot. */
    fun rememberDefault(c: Context) {
        val now = c.packageManager.resolveActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com")).addCategory(Intent.CATEGORY_BROWSABLE), PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName
        if (now != null && now != c.packageName && now != "android") Store.get(c).prefs.edit().putString("browser", now).apply()
    }
    private fun alias(c: Context) = ComponentName(c, "sniffr.watch.LinkGate")
    fun isDefault(c: Context) = Build.VERSION.SDK_INT < 29 || c.getSystemService(RoleManager::class.java).isRoleHeld(RoleManager.ROLE_BROWSER)
    fun gateOn(c: Context) = isDefault(c) && c.packageManager.getComponentEnabledSetting(alias(c)) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED
    fun setGate(c: Context, on: Boolean) = c.packageManager.setComponentEnabledSetting(alias(c), if (on) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP)
}

object Follow {
    /** Asks only the short-link service where a link goes. The site at the end is never contacted. */
    fun end(store: Store, start: Links.Link): Links.Link {
        var at = start
        repeat(5) {
            if (!Links.isShort(at.host)) return at
            val u = URL(at.url.replaceFirst(Regex("^http:", RegexOption.IGNORE_CASE), "https:"))
            val c = u.openConnection() as HttpURLConnection
            c.instanceFollowRedirects = false; c.connectTimeout = 8000; c.readTimeout = 8000
            val next = try { if (c.responseCode in 300..399) c.getHeaderField("Location") else null } finally { c.disconnect() }
            at = next?.let { Links.parse(URL(u, it).toString()) } ?: throw IOException("This short link didn’t say where it goes.")
        }
        if (Links.isShort(at.host)) throw IOException("This short link didn’t say where it goes.")
        return at
    }
}

/** Stands in front of the browser when "Check links before they open" is on. Good links pass straight through. */
class GateActivity : ComponentActivity() {
    private fun go(url: String) { if (!Browser.open(this, url)) Toast.makeText(this, "No browser found to open this link.", Toast.LENGTH_LONG).show() }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(SystemBarStyle.dark(0), SystemBarStyle.dark(0))
        val url = intent?.data?.toString().orEmpty()
        val link = Links.parse(url) ?: return finish()
        thread {
            val store = Store.get(this)
            val v = runCatching { store.check(link) }.getOrNull()
            store.countLinks(1)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                if (v == null || v.level < Level.CAUTION) { go(url); finish() }
                else {
                    store.addAlert(Store.Alert(System.currentTimeMillis(), "Opened link", v.host, v.level, v.reasons))
                    setContent { Look { GateScreen(v, onLeave = { finish() }, onOpen = { go(url); finish() }, onHelp = { startActivity(Intent(this, MainActivity::class.java).setAction("help")); finish() }) } }
                }
            }
        }
    }
}
