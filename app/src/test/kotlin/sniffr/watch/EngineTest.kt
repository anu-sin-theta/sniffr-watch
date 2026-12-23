package sniffr.watch

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.nio.ByteBuffer

class EngineTest {
    private val psl = Psl(JSONObject(File("../extension/data/psl.json").readText()))
    private val link = LinkCheck(JSONObject(File("../ml/models/link.json").readText()), File("../ml/models/link.bin").readBytes(), psl)

    @Test fun `gives the same answers as the extension`() {
        val all = JSONArray(File("src/test/resources/answers.json").readText())
        for (i in 0 until all.length()) {
            val a = all.getJSONObject(i); val h = a.getString("h"); val clean = h.removePrefix("www."); val v = link.check(clean)
            assertEquals(h, a.getString("level"), v.level.name.lowercase())
            assertEquals(h, a.getJSONArray("reasons").strings(), v.reasons)
            assertEquals(h, a.getJSONArray("parents").strings(), psl.parents(h))
            assertEquals(h, a.getString("fp"), Prints.of(h).joinToString("") { "%02x".format(it) })
            if (!a.isNull("model")) { assertEquals(h, a.getDouble("model"), link.model(clean), 1e-9); assertEquals(h, a.getDouble("rule"), link.rule(clean), 1e-9) }
        }
        assertTrue(all.length() > 300)
    }
    private fun find(t: String) = Links.find(t, psl).map { it.host }
    @Test fun `finds links in messages`() {
        assertEquals(listOf("sbi-kyc.top", "bit.ly"), find("Dear user, KYC expired: http://sbi-kyc.top/a?b=1. or visit bit.ly/xyz!"))
        assertEquals(listOf("evil.top"), find("https://sbi.co.in@evil.top/login"))
        assertEquals(listOf("evil.top"), find("HTTPS://WWW.Evil.TOP:8080/x"))
        assertEquals(listOf("evil.top"), find("https:\\\\evil.top\\x"))
    }
    @Test fun `leaves ordinary text alone`() = assertEquals(emptyList<String>(), find("See report.txt at 5.30pm, ok.thanks! mail me@gmail.com v1.2.3 Rs.500"))
    @Test fun `spots the name-before-@ trick`() = assertTrue(Links.parse("https://sbi.co.in@evil.top/")!!.hidesName)
    @Test fun `knows home network addresses`() { assertTrue(Links.isLocal("192.168.1.1")); assertFalse(Links.isLocal("10minutes.com")) }
    @Test fun `list search finds only what is there`() {
        val rows = (0 until 400).map { Prints.of("site$it.com") }.sortedWith { a, b -> a.indices.firstNotNullOfOrNull { i -> ((a[i].toInt() and 255) - (b[i].toInt() and 255)).takeIf { it != 0 } } ?: 0 }
        val b = ByteBuffer.wrap(rows.flatMap { it.toList() }.toByteArray())
        for (i in 0 until 400) assertTrue(Prints.has(b, Prints.of("site$i.com")))
        for (i in 400 until 900) assertFalse(Prints.has(b, Prints.of("site$i.com")))
    }
}
