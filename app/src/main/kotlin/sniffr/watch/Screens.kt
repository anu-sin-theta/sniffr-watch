package sniffr.watch

import android.Manifest
import android.app.NotificationManager
import android.app.role.RoleManager
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.text.format.DateUtils
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val Bg = Color(0xFF0D0B14)
private val Card = Color(0xFF1A1524)
private val Line = Color(0xFF3A3052)
private val Dim = Color(0xFFB3ABC8)
private val Lilac = Color(0xFFA78BFA)
private val Red = Color(0xFFFF7A8E)
private val Green = Color(0xFF69D39B)

@Composable fun Look(content: @Composable () -> Unit) = MaterialTheme(darkColorScheme(primary = Lilac, onPrimary = Bg, background = Bg, surface = Bg, onBackground = Color.White, onSurface = Color.White, onSurfaceVariant = Dim, outline = Line, surfaceVariant = Card)) { Surface(Modifier.fillMaxSize(), color = Bg, content = content) }

@Composable private fun Title(t: String, size: Int = 28) = Text(t, Modifier.semantics { heading() }, fontSize = size.sp, lineHeight = (size * 1.2).sp, fontWeight = FontWeight.Bold, letterSpacing = (-.4).sp)
@Composable private fun Note(t: String, m: Modifier = Modifier) = Text(t, m, color = Dim, fontSize = 15.sp, lineHeight = 21.sp)
@Composable private fun Big(text: String, modifier: Modifier = Modifier, quiet: Boolean = false, enabled: Boolean = true, onClick: () -> Unit) {
    val src = remember { MutableInteractionSource() }
    val down by src.collectIsPressedAsState()
    val s by animateFloatAsState(if (down) .96f else 1f, spring(.5f, 900f), label = "press")
    val m = modifier.graphicsLayer { scaleX = s; scaleY = s }.heightIn(min = 50.dp)
    if (quiet) OutlinedButton(onClick, m, enabled, RoundedCornerShape(14.dp), border = BorderStroke(1.5.dp, Line), interactionSource = src) { Text(text, color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 16.sp) }
    else Button(onClick, m, enabled, RoundedCornerShape(14.dp), interactionSource = src) { Text(text, fontWeight = FontWeight.SemiBold, fontSize = 16.sp) }
}

private fun ago(t: Long) = if (System.currentTimeMillis() - t < 60_000) "just now" else DateUtils.getRelativeTimeSpanString(t, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS).toString()
private fun canAlert(c: Context) = c.getSystemService(NotificationManager::class.java).areNotificationsEnabled()
fun canRead(c: Context) = Settings.Secure.getString(c.contentResolver, "enabled_notification_listeners").orEmpty().split(':').any { ComponentName.unflattenFromString(it)?.packageName == c.packageName }
private fun openAccess(c: Context) {
    val me = ComponentName(c, Guard::class.java).flattenToString()
    val direct = if (Build.VERSION.SDK_INT >= 30) Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS).putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, me) else null
    if (direct == null || runCatching { c.startActivity(direct) }.isFailure) runCatching { c.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }
}
private fun openAppInfo(c: Context) = runCatching { c.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", c.packageName, null))) }

@Composable fun Root(incoming: Incoming?, used: () -> Unit) {
    val c = LocalContext.current
    val store = remember { Store.get(c) }
    var ready by rememberSaveable { mutableStateOf(store.prefs.getBoolean("setup", false)) }
    // A shared link is checked right away, even before setup is finished.
    var visiting by rememberSaveable { mutableStateOf(incoming != null) }
    LaunchedEffect(incoming) { if (incoming != null) visiting = true }
    AnimatedContent(ready || visiting || incoming != null, transitionSpec = { fadeIn(tween(350)) togetherWith fadeOut(tween(200)) }, label = "root") { go ->
        if (go) Home(store, incoming, used) else Setup(store) { store.prefs.edit().putBoolean("setup", true).apply(); ready = true }
    }
}

// ---- first open -------------------------------------------------------------
@Composable private fun Setup(store: Store, done: () -> Unit) {
    val c = LocalContext.current
    var step by rememberSaveable { mutableIntStateOf(0) }
    val progress by store.progress.collectAsState()
    var loaded by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    var tries by remember { mutableIntStateOf(0) }
    var allowed by remember { mutableStateOf(canRead(c)) }
    LifecycleResumeEffect(Unit) { allowed = canRead(c); onPauseOrDispose { } }
    LaunchedEffect(tries) { failed = false; val r = withContext(Dispatchers.IO) { runCatching { store.sync() } }; failed = r.isFailure; loaded = r.isSuccess }
    val alerts = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { done() }
    BackHandler(step > 0) { step-- }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).safeDrawingPadding().padding(24.dp), verticalArrangement = Arrangement.spacedBy(20.dp, Alignment.CenterVertically)) {
        Dog(if (step == 0 && !loaded && !failed) Mood.SNIFF else if (step == 2) Mood.HAPPY else Mood.IDLE, Modifier.size(210.dp).align(Alignment.CenterHorizontally))
        AnimatedContent(step, transitionSpec = { (slideInHorizontally { it / 3 } + fadeIn()) togetherWith (slideOutHorizontally { -it / 3 } + fadeOut()) }, label = "step") { s ->
            Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                when (s) {
                    0 -> {
                        Title("Sniffs out scam links before you tap them.")
                        Note("It checks links on your phone, using small models and a list of about 500,000 reported scam sites.")
                        val p by animateFloatAsState(progress.part, tween(300), label = "load")
                        LinearProgressIndicator({ p }, Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp)), color = Lilac, trackColor = Card, drawStopIndicator = {})
                        Note(if (failed) "Couldn’t reach GitHub. The built-in models still work, but the scam list needs internet." else progress.label, Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                        if (failed) Big("Try again", Modifier.fillMaxWidth(), quiet = true) { tries++ }
                        Big(if (loaded || failed) "Next" else "Getting ready…", Modifier.fillMaxWidth(), enabled = loaded || failed) { step = 1 }
                    }
                    1 -> {
                        Title("Let it watch your messages?")
                        Note("With your OK, Sniffr Watch reads new notifications from apps like WhatsApp and SMS, looks for links, and warns you about bad ones.")
                        Note("This happens only on your phone. Your messages are never saved and never sent anywhere. For a warning, it keeps just the site’s name and which app it came from.")
                        AnimatedVisibility(allowed) { Text("Message guard is on.", color = Green, fontWeight = FontWeight.SemiBold) }
                        if (!allowed) { Big("Turn on message guard", Modifier.fillMaxWidth()) { openAccess(c) }; Restricted(c) }
                        Big(if (allowed) "Next" else "Not now", Modifier.fillMaxWidth(), quiet = !allowed) { step = 2 }
                    }
                    else -> {
                        Title("All set.")
                        Note(if (allowed) "Allow alerts on the next screen, so it can warn you when a scam link arrives." else "You can share any link or message to Sniffr Watch, or paste it in the app.")
                        Note("It will miss some scams, and sometimes it will warn about a good site. No warning doesn’t mean a link is safe.")
                        Big("Start", Modifier.fillMaxWidth()) { if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) alerts.launch(Manifest.permission.POST_NOTIFICATIONS) else done() }
                    }
                }
            }
        }
    }
}
@Composable private fun Restricted(c: Context) {
    if (Build.VERSION.SDK_INT < 33) return
    var show by rememberSaveable { mutableStateOf(false) }
    TextButton({ show = !show }, contentPadding = PaddingValues(0.dp)) { Text("Android says “Restricted setting”?") }
    AnimatedVisibility(show) { Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Note("Android blocks this for apps installed from a file. Try the switch once first. Then open App info, tap the three dots at the top, choose “Allow restricted settings”, and come back.")
        Big("Open App info", quiet = true) { openAppInfo(c) }
    } }
}

// ---- main -------------------------------------------------------------------
private enum class Tab(val label: String) { CHECK("Check"), ALERTS("Warnings"), SETTINGS("Settings") }

@Composable private fun Home(store: Store, incoming: Incoming?, used: () -> Unit) {
    var tab by rememberSaveable { mutableStateOf(Tab.CHECK) }
    var help by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(incoming) { if (incoming != null) { help = incoming.help; if (!incoming.help) tab = Tab.CHECK else used() } }
    BackHandler(help || tab != Tab.CHECK) { if (help) help = false else tab = Tab.CHECK }
    Scaffold(containerColor = Bg, bottomBar = {
        Row(Modifier.fillMaxWidth().background(Card).navigationBarsPadding().padding(8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            for (t in Tab.entries) {
                val on = t == tab && !help
                val bg by animateColorAsState(if (on) Lilac else Color.Transparent, label = "tab")
                Box(Modifier.weight(1f).height(48.dp).clip(RoundedCornerShape(14.dp)).background(bg).clickable(role = Role.Tab) { tab = t; help = false }, Alignment.Center) { Text(t.label, color = if (on) Bg else Dim, fontWeight = FontWeight.SemiBold) }
            }
        }
    }) { pad ->
        AnimatedContent(if (help) null else tab, Modifier.padding(pad).consumeWindowInsets(pad), transitionSpec = { (fadeIn(tween(220)) + scaleIn(tween(220), .97f)) togetherWith fadeOut(tween(120)) }, label = "page") {
            when (it) { null -> Help(); Tab.CHECK -> Check(store, incoming, used) { help = true }; Tab.ALERTS -> Alerts(store) { help = true }; Tab.SETTINGS -> SettingsPage(store) { help = true } }
        }
    }
}

@Composable private fun Check(store: Store, incoming: Incoming?, used: () -> Unit, help: () -> Unit) {
    val c = LocalContext.current
    val scope = rememberCoroutineScope()
    val focus = LocalFocusManager.current
    val haptic = LocalHapticFeedback.current
    var text by rememberSaveable { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var found by remember { mutableStateOf<List<Verdict>?>(null) }
    fun scan(t: String) {
        if (busy || t.isBlank()) return
        text = t; busy = true; found = null; focus.clearFocus()
        scope.launch {
            val r = withContext(Dispatchers.Default) { store.checkText(t).also { store.countLinks(it.size) } }
            delay(850) // long enough to see it sniff
            found = r; busy = false
            haptic.performHapticFeedback(if (r.any { it.level == Level.DANGER }) HapticFeedbackType.LongPress else HapticFeedbackType.TextHandleMove)
        }
    }
    LaunchedEffect(incoming) { if (incoming != null && !incoming.help) { busy = false; scan(incoming.text); used() } }
    val worst = found?.maxOfOrNull { it.level }
    val hidden = found?.any { it.short && it.level < Level.CAUTION } == true
    val mood = when { busy -> Mood.SNIFF; worst == null -> Mood.IDLE; worst >= Level.CAUTION -> Mood.ALERT; hidden || found!!.isEmpty() -> Mood.IDLE; else -> Mood.HAPPY }
    val s by animateDpAsState(if (found == null) 210.dp else 140.dp, spring(.7f, 300f), label = "size")
    Column(Modifier.fillMaxSize().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Dog(mood, Modifier.size(s).align(Alignment.CenterHorizontally))
        AnimatedContent(when { busy -> "Sniffing…"; found == null -> "Got a strange link?"; found!!.isEmpty() -> "No links in there."; worst == Level.DANGER -> "Don’t open that."; worst == Level.CAUTION -> "Be careful with that."; hidden -> "Can’t see where it goes yet."; else -> "Nothing bad found." }, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, transitionSpec = { (slideInVertically { it / 2 } + fadeIn()) togetherWith (slideOutVertically { -it / 2 } + fadeOut()) }, label = "head") { Title(it) }
        OutlinedTextField(text, { text = it }, Modifier.fillMaxWidth(), placeholder = { Text("Paste a link or the whole message") }, minLines = 2, maxLines = 5, shape = RoundedCornerShape(16.dp), colors = OutlinedTextFieldDefaults.colors(unfocusedContainerColor = Card, focusedContainerColor = Card))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Big("Paste and check", Modifier.weight(1f), quiet = text.isNotBlank()) { val clip = c.getSystemService(ClipboardManager::class.java).primaryClip; val t = clip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(c)?.toString().orEmpty(); if (t.isBlank()) found = emptyList() else scan(t) }
            AnimatedVisibility(text.isNotBlank()) { Big("Check", enabled = !busy) { scan(text) } }
        }
        found?.forEachIndexed { i, v -> key(v.url) { Result(store, v, i, { n -> found = found?.map { if (it.url == v.url) n else it } }) } }
        if (worst != null && worst >= Level.CAUTION) Big("I already opened it or typed something", Modifier.fillMaxWidth(), quiet = true, onClick = help)
        if (found == null && !busy) Status(store)
    }
}

@Composable private fun Result(store: Store, v: Verdict, index: Int, change: (Verdict) -> Unit) {
    val c = LocalContext.current
    val scope = rememberCoroutineScope()
    val enter = remember { MutableTransitionState(false) }.apply { targetState = true }
    var asking by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf("") }
    val tone = if (v.short && v.level < Level.CAUTION) Lilac else when (v.level) { Level.DANGER -> Red; Level.CAUTION -> Lilac; Level.OK -> Dim; else -> Green }
    AnimatedVisibility(enter, enter = slideInVertically(spring(.65f, 260f + 40 * index)) { it / 2 } + fadeIn()) {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Card).border(1.5.dp, if (v.level >= Level.CAUTION) tone else Line, RoundedCornerShape(18.dp)).padding(16.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
            Text(when { v.short && v.level < Level.CAUTION -> "A short link. It hides where it goes."; v.level == Level.DANGER -> if (v.listed) "Reported scam site" else "Likely a scam"; v.level == Level.CAUTION -> "Looks suspicious"; v.level == Level.KNOWN -> "Well-known site"; v.level == Level.TRUSTED -> "You trust this site"; else -> "No warning signs found" }, color = tone, fontWeight = FontWeight.Bold)
            Text(v.host, fontFamily = FontFamily.Monospace, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            v.reasons.forEach { Note("•  $it") }
            if (v.level == Level.OK && !v.short) Note(if (v.listReady) "It isn’t on the scam list. That doesn’t prove it’s safe." else "The scam list isn’t downloaded yet, so this is only a partial check.")
            if (v.level == Level.KNOWN && !v.short) Note("Scammers can still share pages or forms on big sites, so read before you type.")
            if (v.short && v.level < Level.CAUTION) {
                Big(if (asking) "Looking…" else "See where it goes", quiet = true, enabled = !asking) { asking = true; problem = ""; scope.launch {
                    withContext(Dispatchers.IO) { runCatching { val end = Follow.end(store, Links.parse(v.url)!!); store.check(end).let { it.copy(url = v.url, reasons = listOf("The short link goes here.") + it.reasons) } } }.onSuccess(change).onFailure { problem = "Couldn’t find out. " + (it.message?.takeIf { m -> m.startsWith("This") } ?: "Check your internet and try again.") }
                    asking = false } }
                Note(problem.ifEmpty { "This asks only ${v.host}. The site at the end isn’t contacted." })
            }
            if (v.level == Level.CAUTION || (v.level == Level.DANGER && !v.listed)) TextButton({ store.trust(v.host, true); change(v.copy(level = Level.TRUSTED, reasons = emptyList())) }, contentPadding = PaddingValues(0.dp)) { Text("I know this site, trust it") }
            if (v.level < Level.CAUTION && !v.short) TextButton({ Browser.open(c, v.url) }, contentPadding = PaddingValues(0.dp)) { Text("Open in browser") }
        }
    }
}

@Composable private fun Status(store: Store) {
    val c = LocalContext.current
    var on by remember { mutableStateOf(canRead(c) && store.prefs.getBoolean("guard", true)) }
    var muted by remember { mutableStateOf(!canAlert(c)) }
    var n by remember { mutableIntStateOf(store.prefs.getInt("checked", 0)) }
    LifecycleResumeEffect(Unit) { on = canRead(c) && store.prefs.getBoolean("guard", true); muted = !canAlert(c); n = store.prefs.getInt("checked", 0); onPauseOrDispose { } }
    val pulse by rememberInfiniteTransition(label = "p").animateFloat(.35f, 1f, infiniteRepeatable(tween(1100), RepeatMode.Reverse), label = "pulse")
    Column(Modifier.fillMaxWidth().padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Box(Modifier.size(10.dp).graphicsLayer { alpha = if (on) pulse else 1f }.clip(RoundedCornerShape(5.dp)).background(if (on) Green else Line))
            Text(if (on) "Watching new messages" else "Message guard is off", fontWeight = FontWeight.SemiBold)
        }
        if (on && muted) { Text("Android is blocking our alerts, so you won’t see a warning when a scam link arrives.", color = Red); Big("Allow alerts", quiet = true) { runCatching { c.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, c.packageName)) } } }
        Note(if (n == 0) "Tip: in any app, share a link and pick Sniffr Watch." else "$n ${if (n == 1) "link" else "links"} checked so far. All on this phone.")
    }
}

@Composable private fun Alerts(store: Store, help: () -> Unit) {
    var list by remember { mutableStateOf(store.alerts()) }
    LifecycleResumeEffect(Unit) { list = store.alerts(); onPauseOrDispose { } }
    DisposableEffect(store) { val l = android.content.SharedPreferences.OnSharedPreferenceChangeListener { _, k -> if (k == "alertsVersion") list = store.alerts() }; store.prefs.registerOnSharedPreferenceChangeListener(l); onDispose { store.prefs.unregisterOnSharedPreferenceChangeListener(l) } }
    if (list.isEmpty()) Column(Modifier.fillMaxSize().padding(24.dp), Arrangement.spacedBy(12.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) { Dog(Mood.IDLE, Modifier.size(150.dp)); Title("No warnings yet", 22); Note("Scam links found in your messages will show up here.") }
    else LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item { Title("Warnings") }
        items(list, key = { "${it.at}${it.host}" }) { a ->
            Column(Modifier.animateItem().fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Card).padding(15.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Text(if (a.level == Level.DANGER) "Likely scam" else "Suspicious", color = if (a.level == Level.DANGER) Red else Lilac, fontWeight = FontWeight.Bold)
                Text(a.host, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.SemiBold)
                Note("${a.app}, ${ago(a.at)}")
                a.reasons.firstOrNull()?.let { Note(it) }
            }
        }
        item { Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) { Big("Clear all", quiet = true) { store.clearAlerts() }; Big("I got scammed", quiet = true, onClick = help) } }
    }
}

@Composable private fun Toggle(title: String, note: String, on: Boolean, change: (Boolean) -> Unit) = Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Card).toggleable(on, role = Role.Switch, onValueChange = change).padding(16.dp), Arrangement.spacedBy(14.dp), Alignment.CenterVertically) {
    Column(Modifier.weight(1f), Arrangement.spacedBy(3.dp)) { Text(title, fontWeight = FontWeight.SemiBold, fontSize = 16.sp); Note(note) }
    Switch(on, null)
}

@Composable private fun SettingsPage(store: Store, help: () -> Unit) {
    val c = LocalContext.current
    val scope = rememberCoroutineScope()
    var tick by remember { mutableIntStateOf(0) }
    LifecycleResumeEffect(Unit) { tick++; onPauseOrDispose { } }
    var guard by remember(tick) { mutableStateOf(canRead(c) && store.prefs.getBoolean("guard", true)) }
    var gate by remember(tick) { mutableStateOf(Browser.gateOn(c)) }
    var caution by remember { mutableStateOf(store.prefs.getBoolean("cautionAlerts", true)) }
    var trusted by remember { mutableStateOf(store.trusted()) }
    var state by remember { mutableStateOf("") }
    val step by store.progress.collectAsState()
    var busy by remember { mutableStateOf(false) }
    val role = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { if (!Browser.isDefault(c)) Browser.setGate(c, false); tick++ }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Title("Settings")
        Toggle("Watch my messages", "Reads new notifications on this phone and checks their links. Your messages are never saved or sent.", guard) { on ->
            store.prefs.edit().putBoolean("guard", on).apply()
            if (on && !canRead(c)) openAccess(c) else guard = on
        }
        if (!canRead(c)) Restricted(c)
        Toggle("Also warn when unsure", "Warns about suspicious links too, not just likely scams.", caution) { caution = it; store.prefs.edit().putBoolean("cautionAlerts", it).apply() }
        Toggle("Check links before they open", "Links you tap go through Sniffr Watch first, then to your browser. Android will ask to make it your default browser app.", gate) { on ->
            if (on) Browser.rememberDefault(c)
            Browser.setGate(c, on); gate = on
            if (on && Build.VERSION.SDK_INT >= 29) scope.launch { delay(400); runCatching { val rm = c.getSystemService(RoleManager::class.java); if (rm.isRoleAvailable(RoleManager.ROLE_BROWSER) && !rm.isRoleHeld(RoleManager.ROLE_BROWSER)) role.launch(rm.createRequestRoleIntent(RoleManager.ROLE_BROWSER)) } }
            else if (on) runCatching { c.startActivity(Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS)) }
        }
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Card).padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Scam list and models", fontWeight = FontWeight.SemiBold, fontSize = 16.sp)
            val at = remember(tick, state) { store.prefs.getLong("syncedAt", 0) }
            Note(if (busy) step.label else state.ifEmpty { if (at == 0L) "Not downloaded yet." else "%,d sites. Updated %s.".format(store.prefs.getInt("sites", 0), ago(at)) }, Modifier.semantics { liveRegion = LiveRegionMode.Polite })
            Note("Gets new ones from GitHub every 6 hours.")
            Big(if (busy) "Updating…" else "Update now", quiet = true, enabled = !busy) { busy = true; scope.launch { val r = withContext(Dispatchers.IO) { runCatching { store.sync(full = true) } }; state = if (r.isSuccess) "" else "Couldn’t update. Check your internet and try again."; tick++; busy = false } }
        }
        if (trusted.isNotEmpty()) { Title("Sites you trust", 19); trusted.sorted().forEach { h -> Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) { Text(h, Modifier.weight(1f), fontFamily = FontFamily.Monospace); TextButton({ store.trust(h, false); trusted = store.trusted() }) { Text("Remove") } } } }
        Big("I think I got scammed", Modifier.fillMaxWidth(), quiet = true, onClick = help)
        val repo = "https://github.com/anu-sin-theta/sniffr-watch"
        Row { TextButton({ Browser.open(c, repo) }) { Text("Source code") }; TextButton({ Browser.open(c, "$repo/blob/main/PRIVACY.md") }) { Text("Privacy") } }
        Note("Version ${BuildConfig.VERSION_NAME}. Scam lists by Phishing.Database, phishunt.io and MetaMask.")
    }
}

@Composable private fun Help() {
    val c = LocalContext.current
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Title("Act fast, and don’t blame yourself.")
        Note("These people do this all day. The first hour matters most, so start at the top.")
        listOf(
            "Money or card details involved? Call your bank now." to "Use the number on your card or in the bank’s own app. Ask them to block the card or account.",
            "In India, call 1930." to "This is the national cyber fraud helpline. Then report it at cybercrime.gov.in.",
            "Typed a password? Change it." to "Open the real site yourself. Change it anywhere else you used it, and turn on two-step login.",
            "Shared an OTP or UPI PIN?" to "Tell your bank that too, and change the PIN.",
            "Installed an app they sent?" to "Turn off the internet, remove the app, and change passwords from another device.",
            "Shared wallet recovery words?" to "Move what is left to a new wallet right away.",
            "Save proof, then stop replying." to "Keep screenshots, numbers, the link and payment IDs. Anyone who offers to get your money back for a fee is running a second scam.",
        ).forEachIndexed { i, (h, t) -> Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) { Text("${i + 1}", color = Lilac, fontWeight = FontWeight.Bold, fontSize = 20.sp); Column { Text(h, fontWeight = FontWeight.SemiBold, fontSize = 16.sp); Note(t) } } }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) { Big("Call 1930") { runCatching { c.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:1930"))) } }; Big("Report online", quiet = true) { Browser.open(c, "https://www.cybercrime.gov.in") } }
        Note("Outside India: call your bank first, then report it. US: reportfraud.ftc.gov. UK: call 159, then reportfraud.police.uk. Australia: scamwatch.gov.au.")
    }
}

@Composable fun GateScreen(v: Verdict, onLeave: () -> Unit, onOpen: () -> Unit, onHelp: () -> Unit) = Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).safeDrawingPadding().padding(24.dp), verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically)) {
    Dog(Mood.ALERT, Modifier.size(190.dp).align(Alignment.CenterHorizontally))
    Title(if (v.listed) "Stop. This is a reported scam site." else if (v.level == Level.DANGER) "Stop. This looks like a scam site." else "Hold on. This link looks odd.")
    Text(v.host, color = Red, fontFamily = FontFamily.Monospace, fontSize = 19.sp, fontWeight = FontWeight.SemiBold)
    v.reasons.forEach { Note("•  $it") }
    Big("Don’t open it", Modifier.fillMaxWidth(), onClick = onLeave)
    Big("I already typed something there", Modifier.fillMaxWidth(), quiet = true, onClick = onHelp)
    TextButton(onOpen, Modifier.align(Alignment.CenterHorizontally)) { Text("I know this site. Open it anyway", color = Dim) }
}
