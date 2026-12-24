package sniffr.watch

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.nio.channels.FileChannel
import java.security.MessageDigest

/** Models, scam list, settings and history. All of it lives in the app's private folder. */
class Store private constructor(private val c: Context) {
    val prefs: SharedPreferences = c.getSharedPreferences("sniffr", Context.MODE_PRIVATE)
    private val dir = File(c.filesDir, "feed").apply { mkdirs() }

    // ---- models: the newest downloaded set, or the ones that came with the app
    private class Tools(val psl: Psl, val link: LinkCheck)
    @Volatile private var tools: Tools? = null
    private fun build(read: (String) -> ByteArray): Tools {
        val psl = Psl(JSONObject(String(read("psl.json"))))
        val link = LinkCheck(JSONObject(String(read("link.json"))), read("link.bin"), psl)
        // A broken or odd model must never go live. These answers should hold for any good one.
        check(link.check("google.com").level == Level.KNOWN && link.check("paypal-secure-login.verify-account.top").level == Level.DANGER) { "The new models gave wrong answers" }
        return Tools(psl, link)
    }
    private fun tools(): Tools = tools ?: synchronized(this) {
        tools ?: run {
            // After an app update, the models inside it are newer than the ones downloaded before it.
            val set = prefs.getString("models", null)?.takeIf { prefs.getInt("modelsFor", 0) == BuildConfig.VERSION_CODE }?.let { File(dir, it) }
            val t = set?.let { f -> runCatching { build { File(f, it).readBytes() } }.getOrNull() } ?: build { c.assets.open(it).use { s -> s.readBytes() } }
            tools = t
            t
        }
    }
    val psl get() = tools().psl

    // ---- the list
    private class Lists(val all: ByteBuffer?, val recent: ByteBuffer?)
    @Volatile private var lists: Lists? = null
    private fun map(name: String) = File(dir, name).takeIf { it.length() > 0 }?.let { f -> f.inputStream().channel.use { it.map(FileChannel.MapMode.READ_ONLY, 0, it.size()) } }
    private fun lists() = lists ?: synchronized(this) { lists ?: Lists(map("all.bin"), map("recent.bin")).also { lists = it } }

    fun check(l: Links.Link): Verdict {
        val t = tools()
        val short = Links.isShort(l.host)
        if (l.host in trusted()) return Verdict(l.host, Level.TRUSTED, url = l.url)
        if (Links.isLocal(l.host)) return Verdict(l.host, Level.OK, listOf("This address is on your own network."), url = l.url)
        var v = t.link.check(l.host)
        val ls = lists()
        if (v.level != Level.KNOWN) {
            val listed = t.psl.parents(l.host).map(Prints::of).any { p -> (ls.all?.let { Prints.has(it, p) } ?: false) || (ls.recent?.let { Prints.has(it, p, Prints.SIZE + 2) } ?: false) }
            if (listed) v = v.copy(level = Level.DANGER, listed = true, reasons = listOf("It is on a public list of reported scam sites.") + v.reasons)
        }
        if (l.hidesName) v = v.copy(level = maxOf(v.level, Level.CAUTION), reasons = v.reasons + "The link has a name before the @ sign to hide the real site.")
        return v.copy(url = l.url, short = short, listReady = ls.all != null)
    }
    fun checkText(text: String) = Links.find(text, psl).map(::check)

    // ---- updates
    data class Progress(val part: Float, val label: String)
    private val lock = Any()
    /** One progress for everyone, so the screen also shows an update the background job started. */
    val progress = kotlinx.coroutines.flow.MutableStateFlow(Progress(0f, "Waking up"))
    private fun step(p: Progress) { progress.value = p }

    /** Downloads what is new. Throws if it could not. Only ever talks to the feed address. */
    fun sync(full: Boolean = false) = synchronized(lock) {
        step(Progress(.03f, "Getting the newest models"))
        val index = JSONObject(String(get("models/index.json", 20_000)))
        if (index.getInt("format") == 1) {
            val files = index.getJSONObject("files")
            val id = "m-" + sha(files.toString().toByteArray()).take(16)
            if (prefs.getString("models", null) != id || prefs.getInt("modelsFor", 0) != BuildConfig.VERSION_CODE) {
                val got = MODEL_FILES.associateWith { n ->
                    val f = files.getJSONObject(n)
                    get("models/$n", 5_000_000).also { check(it.size == f.getInt("size") && sha(it) == f.getString("sha256")) { "A model download was damaged" } }
                }
                val t = build { got.getValue(it) }
                val d = File(dir, id).apply { mkdirs() }
                got.forEach { (n, b) -> File(d, n).writeBytes(b) }
                prefs.edit().putString("models", id).putInt("modelsFor", BuildConfig.VERSION_CODE).commit()
                tools = t
                dir.listFiles { f -> f.name.startsWith("m-") && f.name != id }?.forEach { it.deleteRecursively() }
            }
        }
        val old = System.currentTimeMillis() - prefs.getLong("listAt", 0) > WEEK
        if (full || old || !File(dir, "all.bin").exists()) {
            step(Progress(.2f, "Getting the scam list"))
            save("all.bin", get("all.bin", 20_000_000) { step(Progress(.2f + .7f * it, "Getting the scam list")) }, Prints.SIZE, 5000)
            prefs.edit().putLong("listAt", System.currentTimeMillis()).apply()
        }
        step(Progress(.93f, "Adding the newest scams"))
        save("recent.bin", get("recent.bin", 5_000_000), Prints.SIZE + 2, 0)
        lists = null
        prefs.edit().putLong("syncedAt", System.currentTimeMillis()).putInt("sites", (File(dir, "all.bin").length() / Prints.SIZE).toInt()).apply()
        step(Progress(1f, "Ready"))
    }
    private fun save(name: String, b: ByteArray, row: Int, min: Int) {
        check(b.size % row == 0 && b.size / row >= min) { "The list download was damaged" }
        val tmp = File(dir, "$name.tmp").apply { writeBytes(b) }
        if (!tmp.renameTo(File(dir, name))) throw IOException("Could not save the list")
    }
    private fun get(path: String, max: Int, step: (Float) -> Unit = {}): ByteArray {
        val u = URL(BuildConfig.FEED + path).openConnection() as HttpURLConnection
        u.connectTimeout = 15_000; u.readTimeout = 30_000; u.instanceFollowRedirects = false
        u.setRequestProperty("Accept-Encoding", "identity")
        try {
            if (u.responseCode != 200) throw IOException("The list server answered ${u.responseCode}")
            val size = u.contentLength
            val out = java.io.ByteArrayOutputStream(if (size in 1..max) size else 65536)
            u.inputStream.use { s ->
                val buf = ByteArray(65536)
                while (true) {
                    val n = s.read(buf); if (n < 0) break
                    out.write(buf, 0, n)
                    if (out.size() > max) throw IOException("The download is too big")
                    if (size > 0) step(out.size().toFloat() / size)
                }
            }
            if (size > 0 && out.size() != size) throw IOException("The download stopped early")
            return out.toByteArray()
        } finally { u.disconnect() }
    }
    private fun sha(b: ByteArray) = MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it) }

    // ---- settings and history
    fun trusted(): Set<String> = prefs.getStringSet("trusted", emptySet())!!
    fun trust(host: String, on: Boolean) = prefs.edit().putStringSet("trusted", if (on) trusted() + host else trusted() - host).apply()

    data class Alert(val at: Long, val app: String, val host: String, val level: Level, val reasons: List<String>)
    private val log = File(c.filesDir, "alerts.json")
    @Synchronized fun alerts(): List<Alert> = runCatching {
        val a = JSONArray(log.readText())
        List(a.length()) { i -> a.getJSONObject(i).let { Alert(it.getLong("at"), it.getString("app"), it.getString("host"), Level.valueOf(it.getString("level")), it.getJSONArray("why").strings()) } }
    }.getOrDefault(emptyList())
    /** Keeps the site and the app's name only. The message itself is never saved. */
    @Synchronized fun addAlert(a: Alert) = writeAlerts((listOf(a) + alerts()).take(100))
    @Synchronized fun clearAlerts() = writeAlerts(emptyList())
    private fun writeAlerts(l: List<Alert>) {
        log.writeText(JSONArray(l.map { JSONObject().put("at", it.at).put("app", it.app).put("host", it.host).put("level", it.level.name).put("why", JSONArray(it.reasons)) }).toString())
        prefs.edit().putInt("alertsVersion", prefs.getInt("alertsVersion", 0) + 1).apply()
    }
    fun countLinks(n: Int) = prefs.edit().putInt("checked", prefs.getInt("checked", 0) + n).apply()

    companion object {
        private const val WEEK = 7 * 864e5.toLong()
        private val MODEL_FILES = listOf("link.json", "link.bin", "psl.json")
        @Volatile private var one: Store? = null
        fun get(c: Context) = one ?: synchronized(this) { one ?: Store(c.applicationContext).also { one = it } }
    }
}
