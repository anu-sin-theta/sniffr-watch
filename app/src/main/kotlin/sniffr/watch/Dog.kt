package sniffr.watch

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.*
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import kotlin.math.PI
import kotlin.math.sin

enum class Mood { CLOSED, IDLE, SNIFF, HAPPY, ALERT }

private val White = Color.White
private val Shade = Color(0xFFE4DCF7)
private val Ink = Color(0xFF0D0B14)
private val Purple = Color(0xFF6D28D9)
private val Lilac = Color(0xFFA78BFA)

private fun poly(points: String, mirror: Boolean = false) = Path().apply {
    points.split(' ').forEachIndexed { i, p ->
        val (x, y) = p.split(',').map(String::toFloat)
        val px = if (mirror) 200 - x else x
        if (i == 0) moveTo(px, y) else lineTo(px, y)
    }
    close()
}
private fun both(points: String) = arrayOf(poly(points), poly(points, true))

private object Parts {
    val shell = both("100,34 58,50 46,96 58,142 100,172"); val shellIn = both("92,58 70,66 64,96 70,126 92,142"); val shellEye = both("86,82 76,86 76,106 86,110")
    val ear = both("58,58 36,66 22,98 26,130 42,136 54,108"); val earIn = both("52,70 40,76 32,100 35,120 42,122 48,104")
    val cheek = both("52,96 64,122 74,150 58,140 46,116")
    val collar = poly("64,170 136,170 126,186 74,186"); val tag = poly("92,172 108,172 112,184 100,194 88,184")
    val jaw = poly("80,150 120,150 112,172 88,172"); val jawIn = poly("92,158 108,158 104,167 96,167")
    val skull = poly("64,54 136,54 152,90 138,120 62,120 48,90"); val skullIn = both("64,54 84,54 78,76 56,74")
    val muzzle = poly("80,102 120,102 134,140 118,160 82,160 66,140"); val muzzleIn = both("80,102 90,102 86,132 66,140")
    val nose = poly("84,112 116,112 110,130 100,135 90,130"); val shine = poly("90,115 104,115 101,120 92,120")
    val crest = poly("90,38 110,38 116,78 100,96 84,78"); val crestIn = poly("96,46 104,46 107,74 100,82 93,74")
    val eye = both("60,86 88,94 83,105 65,101"); val glow = both("64,90 84,96 81,102 67,99")
    val mouth = Path().apply { moveTo(100f, 134f); lineTo(100f, 144f); moveTo(80f, 142f); lineTo(89f, 151f); lineTo(100f, 144f); lineTo(111f, 151f); lineTo(120f, 142f) }
}

/** The robot dog. It unfolds from its armour, and its mood follows what the app is doing. */
@Composable
fun Dog(mood: Mood, modifier: Modifier = Modifier) {
    val open = remember { Animatable(0f) }
    LaunchedEffect(mood == Mood.CLOSED) { open.animateTo(if (mood == Mood.CLOSED) 0f else 1f, tween(if (mood == Mood.CLOSED) 700 else 1500, easing = LinearEasing)) }
    val loop = rememberInfiniteTransition(label = "dog")
    val beat by loop.animateFloat(0f, 1f, infiniteRepeatable(tween(4200, easing = LinearEasing)), label = "beat")
    val fast by loop.animateFloat(0f, 1f, infiniteRepeatable(tween(520, easing = LinearEasing)), label = "fast")
    val sniff by animateFloatAsState(if (mood == Mood.SNIFF) 1f else 0f, tween(250), label = "sniff")
    val alert by animateFloatAsState(if (mood == Mood.ALERT) 1f else 0f, spring(.45f, 300f), label = "alert")
    val happy by animateFloatAsState(if (mood == Mood.HAPPY) 1f else 0f, tween(300), label = "happy")
    val light by animateColorAsState(if (mood == Mood.ALERT) Color(0xFFFF4D6A) else if (mood == Mood.HAPPY) Color(0xFF69D39B) else Lilac, tween(300), label = "light")

    Canvas(modifier.semantics { contentDescription = "" }) {
        val o = open.value
        val wave = sin(beat * 2 * PI).toFloat()
        val quick = sin(fast * 2 * PI).toFloat()
        scale(size.minDimension / 200f, pivot = Offset.Zero) {
            // Rings spread out while it sniffs.
            if (sniff > 0f) for (i in 0..2) { val r = (beat * 3 + i / 3f) % 1f; drawCircle(Lilac.copy(alpha = (1 - r) * .35f * sniff), 40 + 58 * r, Offset(100f, 104f), style = Stroke(2f)) }
            if (alert > 0f) drawCircle(Color(0xFFFF4D6A).copy(alpha = (.10f + .07f * wave) * alert.coerceIn(0f, 1f)), 96f, Offset(100f, 104f))
            translate(top = wave * 1.6f - happy * kotlin.math.abs(quick) * 6f, left = alert.coerceIn(0f, 1f) * quick * 1.4f) {
                part(o, .52f, .74f, dy = -40f, from = .45f) { fill(Parts.collar, Purple); fill(Parts.tag, White) }
                for (side in 0..1) {
                    val s = if (side == 0) 1f else -1f
                    val wag = happy * quick * 9f + sniff * wave * 4f
                    part(o, .62f, .92f, dx = 38f * s, dy = 22f, turn = 110f * s, from = .4f, pivot = Offset(if (side == 0) 56f else 144f, 62f), extra = (alert * 26f + wag) * s) { fill(Parts.ear[side], Ink, Lilac); fill(Parts.earIn[side], Purple, Purple) }
                    part(o, .56f, .8f, dx = 34f * s, from = .5f) { fill(Parts.cheek[side], Ink, Lilac) }
                }
                part(o, .52f, .74f, dy = -40f + 0f, from = .45f) { fill(Parts.jaw, Ink, Lilac); fill(Parts.jawIn, light, light) }
                part(o, .3f, .56f, from = .5f) { fill(Parts.skull, White); Parts.skullIn.forEach { fill(it, Shade) } }
                part(o, .5f, .74f, dy = -40f, from = .45f) {
                    fill(Parts.muzzle, White); Parts.muzzleIn.forEach { fill(it, Shade) }
                    drawPath(Parts.mouth, Ink, style = Stroke(3f, cap = StrokeCap.Round, join = StrokeJoin.Round))
                    val n = sniff * quick
                    withTransform({ translate(0f, -3f * n.coerceAtLeast(0f)); scale(1 + .06f * n, 1 + .06f * n, Offset(100f, 122f)) }) { fill(Parts.nose, Ink, Lilac); fill(Parts.shine, Lilac, Lilac) }
                }
                part(o, .5f, .72f, dy = 44f, from = .5f) { fill(Parts.crest, Purple); fill(Parts.crestIn, light, light) }
                val eyes = ((o - .86f) / .14f).coerceIn(0f, 1f).let { if (it in .3f..<.55f) .2f else it } // a flicker as they switch on
                if (eyes > 0f) { val blink = if (beat in .94f..<.965f && alert < .5f) .12f else 1f
                    Parts.eye.forEach { drawPath(it, Ink, alpha = eyes) }
                    withTransform({ translate(left = sniff * wave * 4f); scale(1f, blink, Offset(100f, 96f)) }) { Parts.glow.forEach { drawPath(it, light, alpha = eyes) } } }
                // The armour swings away first.
                val a = (o / .5f).coerceIn(0f, 1f)
                if (a < 1f) for (side in 0..1) { val s = if (side == 0) -1f else 1f; val e = FastOutSlowInEasing.transform(a)
                    withTransform({ translate(58f * s * e, 10f * e); rotate(50f * s * e, Offset(100f, 104f)); scale(1 - .65f * e, 1 - .65f * e, Offset(100f, 104f)) }) {
                        val f = 1f - ((a - .5f) * 2).coerceIn(0f, 1f)
                        fill(Parts.shell[side], Ink, Lilac, f); fill(Parts.shellIn[side], Purple, Ink, f); fill(Parts.shellEye[side], White, White, f)
                    } }
            }
        }
    }
}

private val Snap = CubicBezierEasing(.3f, 1.5f, .5f, 1f)
private inline fun DrawScope.part(open: Float, start: Float, end: Float, dx: Float = 0f, dy: Float = 0f, turn: Float = 0f, from: Float = 1f, pivot: Offset = Offset(100f, 104f), extra: Float = 0f, draw: DrawScope.() -> Unit) {
    val raw = ((open - start) / (end - start)).coerceIn(0f, 1f)
    if (raw <= 0f) return
    val t = Snap.transform(raw); val left = 1 - t
    withTransform({ translate(dx * left, dy * left); rotate(turn * left + extra, pivot); scale(from + (1 - from) * t, from + (1 - from) * t, pivot) }) { draw() }
}
private fun DrawScope.fill(p: Path, c: Color, edge: Color = Ink, alpha: Float = 1f) { drawPath(p, c, alpha); drawPath(p, edge, alpha, Stroke(2.5f, join = StrokeJoin.Round)) }
