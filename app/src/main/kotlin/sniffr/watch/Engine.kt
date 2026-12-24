package sniffr.watch

import org.json.JSONArray
import org.json.JSONObject
import java.net.IDN
import java.security.MessageDigest
import kotlin.math.max
import kotlin.math.sqrt

/** Everything here runs on the phone and matches the extension's code in extension/core. EngineTest checks that. */

class Psl(json: JSONObject) {
    private val icann = json.getJSONArray("icann").strings().toHashSet()
    private val all = HashSet(icann).apply { addAll(json.getJSONArray("shared").strings()) }

    private fun reg(host: String, rules: Set<String>): String? {
        val p = host.split('.')
        for (i in p.indices) {
            if (p.drop(i).joinToString(".") in rules || "*." + p.drop(i + 1).joinToString(".") in rules)
                return if (i > 0) p.drop(i - 1).joinToString(".") else null
        }
        return if (p.size > 1) p.takeLast(2).joinToString(".") else null
    }

    /** The part somebody registered. A page on a shared host counts as its own site. */
    fun reg(host: String) = reg(host, all)
    fun icannReg(host: String) = reg(host, icann)
    fun isShared(host: String) = reg(host) != icannReg(host)
    fun isRealEnding(host: String) = host.substringAfterLast('.') in icann

    /** a.b.evil.com also checks b.evil.com and evil.com, but never the shared part. */
    fun parents(host: String): List<String> {
        val top = reg(host) ?: return emptyList()
        val out = mutableListOf(host)
        while (out.last() != top && out.size < 5) out += out.last().substringAfter('.')
        if (top !in out) out += top
        return out
    }
}

fun JSONArray.strings() = List(length()) { getString(it) }

enum class Level { KNOWN, TRUSTED, OK, CAUTION, DANGER }

data class Verdict(val host: String, val level: Level, val reasons: List<String> = emptyList(), val listed: Boolean = false, val listReady: Boolean = true, val short: Boolean = false, val url: String = "")

class LinkCheck(meta: JSONObject, private val weights: ByteArray, private val psl: Psl) {
    private val allow = meta.getJSONArray("allow").strings().toHashSet()
    private val brands = meta.getJSONArray("brands").strings()
    private val names = meta.optJSONArray("names")?.strings().orEmpty()
    private val real = meta.optJSONArray("real")?.strings().orEmpty().toHashSet()
    private val lures = meta.optString("lures").takeIf { it.isNotEmpty() }?.let(::Regex)
    private val words = Regex(meta.getString("words"))
    private val risky = Regex(meta.getString("risky_tlds"))
    private val ngrams = meta.getJSONArray("ngrams").let { a -> IntArray(a.length()) { a.getInt(it) } }
    private val mask = (1 shl meta.getInt("bits")) - 1
    private val scale = meta.getDouble("scale")
    private val bias = meta.getDouble("bias")
    private fun limit(meta: JSONObject, level: String, kind: String) = meta.getJSONObject("thresholds").getJSONObject(level).getDouble(kind)
    private val highRule = limit(meta, "high", "rule")
    private val highModel = limit(meta, "high", "model")
    private val midRule = limit(meta, "medium", "rule")
    private val midModel = limit(meta, "medium", "model")

    init { require(weights.size == mask + 1) { "The model file has the wrong size" } }

    fun model(host: String): Double {
        val r = psl.reg(host) ?: host
        val sub = if (host.length > r.length) host.dropLast(r.length + 1) else ""
        val s = ("^" + (if (sub.isNotEmpty()) "$sub|" else "") + r + "$").toByteArray()
        val seen = HashSet<Int>()
        for (n in ngrams) for (i in 0..s.size - n) {
            var h = -2128831035 xor n // FNV-1a start value, 2166136261
            for (k in 0 until n) h = (h xor (s[i + k].toInt() and 255)) * 16777619
            seen += (h xor (h ushr 15)) and mask
        }
        return seen.sumOf { weights[it].toInt() } * scale / sqrt(max(seen.size, 1).toDouble()) + bias
    }

    private fun plain(s: String) = s.replace("-", "").replace('0', 'o').replace('1', 'l')

    /** Finds a famous name in the address. A name listed as "!name" must start a word. Same as copiedName in link.js. */
    private fun copiedName(host: String): String? = names.firstOrNull { n ->
        if (n[0] == '!') host.split('.').any { l -> val w = l.split('-'); w.indices.any { i -> plain(w.drop(i).joinToString("")).startsWith(n.substring(1)) } }
        else n in plain(host)
    }?.removePrefix("!")

    /** A famous name on a site that isn't one of the real ones. */
    private fun fake(host: String): String? {
        val r = psl.icannReg(host) ?: host
        val shared = psl.isShared(host)
        if (r in real && !shared) return null
        val n = copiedName(host) ?: return null
        return if (plain(r.substringBefore('.')) == n && !shared && !risky.containsMatchIn(host)) null else n // probably the brand's own site in another country
    }

    private fun brandIn(host: String): String? {
        val z = plain(host)
        return brands.firstOrNull { it in z }
    }

    fun rule(host: String): Double {
        fun Boolean.n() = if (this) 1.0 else 0.0
        return 2 * (brandIn(host) != null).n() + words.containsMatchIn(host).n() + risky.containsMatchIn(host).n() + (host.count { it == '-' } > 1).n() + 0.5 * psl.isShared(host).n()
    }

    private fun known(host: String): Boolean {
        if (TRUSTED.containsMatchIn(host)) return true
        val r = psl.icannReg(host)
        return r in allow && (host == r || !psl.isShared(host))
    }

    fun check(host: String): Verdict {
        if (known(host)) return Verdict(host, Level.KNOWN)
        val r = rule(host)
        val m = model(host)
        val f = fake(host)
        val rest = if (f == null) "" else plain(host).replaceFirst(f, " ")
        val lured = f != null && (m > midModel || (!psl.isShared(host) && (words.containsMatchIn(rest) || lures?.containsMatchIn(rest) == true || risky.containsMatchIn(host))))
        val level = if (r > highRule || m > highModel || lured) Level.DANGER else if (r > midRule || m > midModel || f != null) Level.CAUTION else Level.OK
        val why = mutableListOf<String>()
        if (level != Level.OK) {
            val b = f ?: brandIn(host)
            if (b != null && (f != null || b.length > 4 || b in host.split('.', '-'))) why += "The address uses the name ${pretty(b)}, but it isn’t one of the official ${pretty(b)} sites we know."
            if (m > midModel) why += "The address is written like ones scammers use."
            risky.find(host)?.let { why += "Scammers often use addresses ending in ${it.value}" }
            if (psl.isShared(host)) why += "It sits on a service where anyone can put up a page."
            if (why.isEmpty()) why += "Several parts of the address look unusual."
        }
        return Verdict(host, level, why)
    }

    companion object {
        private val TRUSTED = Regex("\\.(bank|gov|nic)\\.in$")
        private val NAMES = "PayPal WhatsApp LinkedIn DocuSign MetaMask PhonePe FedEx DHL USPS UPS HSBC SBI HDFC ICICI iCloud KuCoin OpenSea TrustWallet BankID MyGov AxisBank YouTube TikTok OpenAI ChatGPT OneDrive SharePoint GoDaddy McAfee AliExpress PlayStation NatWest CoinMarketCap CoinGecko PancakeSwap WalletConnect HDFCBank ICICIBank IRCTC EPFIndia UIDAI".split(' ').associateBy { it.lowercase() }
        fun pretty(b: String) = NAMES[b] ?: b.replaceFirstChar { it.uppercase() }
    }
}

/** The list holds 5-byte fingerprints, sorted. "recent" rows carry two more bytes, the day they were added. */
object Prints {
    const val SIZE = 5
    fun of(host: String): ByteArray = MessageDigest.getInstance("SHA-256").digest(host.toByteArray()).copyOf(SIZE)
    fun has(b: java.nio.ByteBuffer, fp: ByteArray, row: Int = SIZE): Boolean {
        var lo = 0
        var hi = b.limit() / row - 1
        while (lo <= hi) {
            val mid = (lo + hi) ushr 1
            var d = 0
            var i = 0
            while (i < SIZE && d == 0) { d = (b.get(mid * row + i).toInt() and 255) - (fp[i].toInt() and 255); i++ }
            if (d == 0) return true
            if (d < 0) lo = mid + 1 else hi = mid - 1
        }
        return false
    }
}

object Links {
    private val FULL = Regex("https?://[^\\s<>\"'\\p{Cntrl}]+", RegexOption.IGNORE_CASE)
    private val BARE = Regex("(?<![\\w@./-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+[a-z]{2,}(?![\\w@-])(?:[/?#][^\\s<>\"']*)?", RegexOption.IGNORE_CASE)
    private val SHORT = "bit.ly tinyurl.com t.co goo.gl is.gd cutt.ly rb.gy ow.ly buff.ly shorturl.at t.ly tiny.cc s.id rebrand.ly bl.ink v.gd lnkd.in surl.li".split(' ').toSet()
    fun isShort(host: String) = host in SHORT

    data class Link(val url: String, val host: String, val hidesName: Boolean)

    /** Reads the host the way a browser would: "https://sbi.co.in@evil.top" goes to evil.top. */
    fun parse(raw: String): Link? {
        val m = Regex("^https?:[/\\\\]{2,}([^/\\\\?#]+)", RegexOption.IGNORE_CASE).find(raw) ?: return null
        val auth = m.groupValues[1]
        val at = auth.lastIndexOf('@')
        val host = auth.substring(at + 1).substringBefore(':').trim('.').lowercase()
        val ascii = runCatching { IDN.toASCII(host).lowercase() }.getOrNull()?.removePrefix("www.") ?: return null
        if ('.' !in ascii || !ascii.matches(Regex("[a-z0-9._-]+"))) return null
        return Link(raw, ascii, at >= 0)
    }

    fun isLocal(h: String) = h.matches(Regex("(127|10)\\.[\\d.]+|192\\.168\\.[\\d.]+|169\\.254\\.[\\d.]+|172\\.(1[6-9]|2\\d|3[01])\\.[\\d.]+|0\\.[\\d.]+")) || h.matches(Regex(".*\\.(local|localhost|test|internal|lan|home\\.arpa)"))

    fun find(text: String, psl: Psl, max: Int = 20): List<Link> {
        val out = LinkedHashMap<String, Link>()
        fun add(raw: String, bare: Boolean) {
            val clean = raw.trimEnd('.', ',', ';', ':', '!', '?', ')', ']', '}', '\'', '"', '*', '_', '…')
            val l = parse(if (bare) "http://$clean" else clean) ?: return
            // "file.txt" and "ok.thanks" are not links, so bare names need a real ending.
            if (bare && !psl.isRealEnding(l.host)) return
            out.putIfAbsent(l.url, l)
        }
        val t = text.take(20000)
        FULL.findAll(t).forEach { add(it.value, false) }
        BARE.findAll(FULL.replace(t, " ")).forEach { add(it.value, true) }
        return out.values.take(max)
    }
}
