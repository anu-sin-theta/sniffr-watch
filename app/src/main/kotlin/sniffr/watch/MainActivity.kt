package sniffr.watch

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.mutableStateOf

class MainActivity : ComponentActivity() {
    private val incoming = mutableStateOf<Incoming?>(null)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(SystemBarStyle.dark(0), SystemBarStyle.dark(0))
        if (savedInstanceState == null) incoming.value = read(intent)
        setContent { Look { Root(incoming.value) { incoming.value = null } } }
    }
    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); setIntent(intent); incoming.value = read(intent) }
    private fun read(i: Intent?): Incoming? = when (i?.action) {
        Intent.ACTION_SEND -> listOfNotNull(i.getStringExtra(Intent.EXTRA_SUBJECT), i.getStringExtra(Intent.EXTRA_TEXT)).joinToString("\n").takeIf { it.isNotBlank() }?.let { Incoming(it.take(20000)) }
        Intent.ACTION_PROCESS_TEXT -> i.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)?.let { Incoming(it.toString().take(20000)) }
        "alert" -> i.getStringExtra("url")?.let { Incoming(it) }
        "help" -> Incoming("", help = true)
        else -> null
    }
}
data class Incoming(val text: String, val help: Boolean = false)
