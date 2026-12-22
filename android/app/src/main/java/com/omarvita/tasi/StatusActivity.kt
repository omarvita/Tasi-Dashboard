package com.omarvita.tasi

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Plain status page: are alerts working, when was the last check, what was sent. */
class StatusActivity : Activity() {
    private lateinit var txt: TextView
    private lateinit var upd: Button
    private val h = Handler(Looper.getMainLooper())
    private val tick = object : Runnable { override fun run() { fill(); h.postDelayed(this, 1500) } }
    override fun onCreate(b: Bundle?) {
        super.onCreate(b); title = "TASI alerts"
        val pad = (20 * resources.displayMetrics.density).toInt()
        val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(pad, pad * 2, pad, pad) }
        txt = TextView(this).apply { textSize = 16f; setTextColor(Color.WHITE); setLineSpacing(0f, 1.25f) }
        fun btn(l: String, f: (View) -> Unit) = Button(this).apply { text = l; isAllCaps = false; setOnClickListener(f) }
        box.addView(txt)
        upd = btn("📲 Download the new version") { startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(getString(R.string.apk_url)))) }
        box.addView(upd)
        box.addView(btn("Check now") { CheckWorker.now(this); Store.setStatus(this, "Checking…"); fill() })
        box.addView(btn("Send me a test alert") { Notes.show(this, "TASI test", "Alerts from this app look like this.", "test", getString(R.string.base_url) + "TASI_Dashboard.html?source=alert#alerts") })
        box.addView(btn("Notification settings") { startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName)) })
        box.addView(btn("Battery settings") { runCatching { startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)) } })
        box.addView(btn("Open the dashboard") { startActivity(Intent(this, MainActivity::class.java)); finish() })
        setContentView(ScrollView(this).apply { setBackgroundColor(Color.parseColor("#111418")); fitsSystemWindows = true; addView(box) })
    }
    override fun onResume() { super.onResume(); h.post(tick) }
    override fun onPause() { super.onPause(); h.removeCallbacks(tick) }
    private fun fill() {
        val f = SimpleDateFormat("d MMM yyyy, HH:mm", Locale.ENGLISH); val s = Store.sync(this)
        val n = s?.optJSONObject("prefs")?.optJSONArray("myTickers")?.length() ?: 0; val k = s?.optJSONObject("price")?.length() ?: 0
        val v = Checker.version(this); val newer = Store.latest(this) > v; upd.visibility = if (newer) View.VISIBLE else View.GONE
        val free = getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(packageName)
        txt.text = buildString {
            append("🔔 TASI alerts\n\n")
            append(if (Notes.allowed(this@StatusActivity)) "✅ Notifications are allowed\n" else "❌ Notifications are switched off — tap “Notification settings”\n")
            append(if (s == null) "❌ No list yet — open the dashboard and tap anything once\n" else "✅ List from the dashboard: $n stock${if (n == 1) "" else "s"}, $k price alert${if (k == 1) "" else "s"} (${f.format(Date(Store.syncAt(this@StatusActivity)))})\n")
            append(if (Store.statusAt(this@StatusActivity) > 0) "🕑 Last check ${f.format(Date(Store.statusAt(this@StatusActivity)))}: ${Store.status(this@StatusActivity)}\n" else "🕑 Not checked yet\n")
            append(if (free) "✅ The battery saver leaves this app alone\n" else "ℹ️ If alerts come late: “Battery settings” → TASI → Don’t optimise\n")
            append(if (newer) "📲 A new version of this app is ready (1.${Store.latest(this@StatusActivity)}, you have 1.$v)\n" else "✅ App version 1.$v\n")
            append("\nChecks about every two hours. Your list stays on this phone.\n")
        }
    }
}
