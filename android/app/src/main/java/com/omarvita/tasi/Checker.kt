package com.omarvita.tasi

import android.content.Context
import androidx.javascriptengine.JavaScriptSandbox
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

/** One check: the public scores file → the dashboard's own alert rules → notifications; then the price alerts. */
object Checker {
    private val TASI = Regex("""TADAWUL:(\d{4})""")

    /** Full screen needs the site's consent file to name this app AND the signature it was built with. */
    private fun checkLink(c: Context) = runCatching {
        val u = URL(c.getString(R.string.base_url)); val txt = get("${u.protocol}://${u.authority}/.well-known/assetlinks.json")
        val sig = c.packageManager.getPackageInfo(c.packageName, android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES).signingInfo!!.apkContentsSigners[0].toByteArray()
        val fp = java.security.MessageDigest.getInstance("SHA-256").digest(sig).joinToString(":") { "%02X".format(it) }
        txt.contains("\"${c.packageName}\"") && txt.uppercase().contains(fp)
    }.getOrDefault(false)

    fun run(c: Context): String {
        runCatching { update(c) }
        val base = c.getString(R.string.base_url)
        val sync = Store.sync(c)
        // Price alerts first and on their own: they need only one price request, so a missing or newer scores file must not stop them.
        val (n, priceTxt) = runCatching { prices(c, sync, base) }.getOrElse { Pair(0, "price alerts could not be checked (${it.message})") }
        val feed = get(base + "data/signals.json")
        val snap = Store.snapFile(c)
        val out = JSONObject(rules(c, feed, if (snap.exists()) snap.readText() else "", (sync?.optJSONObject("prefs") ?: JSONObject()).toString(), Store.log(c).toString(), base))
        if (!out.isNull("unsupported")) return done(c, "The app needs an update to read the newest scores file. $priceTxt".trim())
        val notes = out.getJSONArray("notes")
        // Notifications switched off: remember nothing, so these alerts come as soon as they are allowed instead of being lost.
        if (notes.length() > 0 && !Notes.allowed(c)) { MonthWidget.update(c); return done(c, "${out.getJSONArray("alerts").length()} new alerts are waiting: notifications are switched off.") }
        for (i in 0 until notes.length()) notes.getJSONObject(i).let { Notes.show(c, it.getString("title"), it.getString("body"), it.getString("tag"), it.getString("url")) }
        out.optJSONObject("snap")?.let { s -> val t = java.io.File(c.filesDir, "snap.tmp"); t.writeText(s.toString()); t.renameTo(snap) }
        Store.addLog(c, out.getJSONArray("alerts"))
        Store.setLinked(c, checkLink(c))
        MonthWidget.update(c)
        val k = out.getJSONArray("alerts").length() + n
        return done(c, (if (out.getBoolean("first")) "First check done — alerts start from the next change." else if (k == 0) "Checked, nothing new." else "$k new alert${if (k == 1) "" else "s"}.") + (if (priceTxt.isEmpty()) "" else " $priceTxt"))
    }

    fun version(c: Context): Int = androidx.core.content.pm.PackageInfoCompat.getLongVersionCode(c.packageManager.getPackageInfo(c.packageName, 0)).toInt()

    /** A new version of this app? Looked up twice a day in the project's public release list; one notice per version, tap = download. */
    private fun update(c: Context) {
        if (System.currentTimeMillis() - Store.latestAt(c) > 12 * 3600_000L) Store.setLatest(c, Release.number(JSONObject(get(c.getString(R.string.release_url))).optString("tag_name")))
        val n = Store.latest(c)
        if (n > version(c) && n > Store.announced(c) && Notes.allowed(c)) {
            Notes.show(c, "📲 App update ready", "Tap to download the new version, then open the file to install it. Your list stays.", "update", c.getString(R.string.apk_url), download = true)
            Store.setAnnounced(c, n)
        }
    }

    private fun done(c: Context, s: String): String { Store.setStatus(c, s); return s }

    /** The JavaScript runs in Android's isolated sandbox: no network, no files, no access to the app. */
    private fun rules(c: Context, feed: String, prev: String, prefs: String, log: String, base: String): String {
        check(JavaScriptSandbox.isSupported()) { "Update “Android System WebView” in the Play Store" }
        val box = JavaScriptSandbox.createConnectedInstanceAsync(c).get(30, TimeUnit.SECONDS)
        try {
            val iso = box.createIsolate()
            val js = c.assets.open("alerts.js").bufferedReader().use { it.readText() }
            fun ev(s: String): String = iso.evaluateJavaScriptAsync(s).get(30, TimeUnit.SECONDS) ?: ""
            ev("$js;'ok'")
            ev("var F=${JSONObject.quote(feed)};'ok'")      // sent in parts: one message to the sandbox is limited to about 1 MB
            ev("var P=${JSONObject.quote(prev)};'ok'")
            return ev("TasiAlerts.run(F,P,${JSONObject.quote(prefs)},${JSONObject.quote(log)},${System.currentTimeMillis()},${JSONObject.quote(base)})")
        } finally { box.close() }
    }

    /** Prices of the WHOLE market in one request (so nobody learns which stocks are watched), compared on the phone. */
    private fun prices(c: Context, sync: JSONObject?, base: String): Pair<Int, String> {
        val al = sync?.optJSONObject("price") ?: return Pair(0, "")
        if (al.length() == 0) { Store.setFired(c, emptySet()); return Pair(0, "") }
        val body = """{"columns":["name","close"],"range":[0,600]}"""
        val rows = JSONObject(post(c.getString(R.string.price_url), body)).getJSONArray("data")
        val px = HashMap<String, Double>()
        for (i in 0 until rows.length()) { val r = rows.getJSONObject(i); val d = r.getJSONArray("d"); if (!d.isNull(1)) TASI.matchEntire(r.optString("s"))?.let { m -> px[m.groupValues[1] + ".SR"] = d.getDouble(1) } }
        val fired = Store.fired(c); val valid = HashSet<String>(); val log = JSONArray(); var n = 0
        for (tk in al.keys()) {
            val a = al.getJSONObject(tk); val target = a.optDouble("target"); val dir = a.optString("dir"); val key = "$tk|$dir|$target"; valid.add(key)
            val p = px[tk] ?: continue
            if (!PriceRule.hit(p, target, dir) || key in fired || !Notes.allowed(c)) continue
            val msg = "${tk.removeSuffix(".SR")} is at ${PriceRule.txt(p)} SAR — ${if (dir == "above") "above" else "below"} your ${PriceRule.txt(target)}"
            Notes.show(c, "🔔 Price alert", msg, "price-$tk", base + "TASI_Dashboard.html?source=alert#stock=" + android.net.Uri.encode(tk))
            fired.add(key); n++
            log.put(JSONObject().put("tk", tk).put("type", "price").put("msg", msg).put("t", java.time.Instant.now().toString()))
        }
        fired.retainAll(valid); Store.setFired(c, fired); if (n > 0) Store.addLog(c, log)
        return Pair(n, "${al.length()} price alert${if (al.length() == 1) "" else "s"} checked.")
    }

    private fun open(u: String) = (URL(u).openConnection() as HttpURLConnection).apply { connectTimeout = 20000; readTimeout = 30000; setRequestProperty("User-Agent", "TASI-app") }
    private fun read(h: HttpURLConnection): String = try { check(h.responseCode == 200) { "server answered ${h.responseCode}" }; h.inputStream.bufferedReader().use { it.readText() } } finally { h.disconnect() }
    private fun get(u: String) = read(open(u).apply { useCaches = false; setRequestProperty("Cache-Control", "no-cache") })
    private fun post(u: String, body: String) = read(open(u).apply { requestMethod = "POST"; doOutput = true; setRequestProperty("Content-Type", "text/plain"); outputStream.use { it.write(body.toByteArray()) } })
}

object Release {
    /** "android-v1.14" → 14; anything else → 0 */
    fun number(tag: String): Int = Regex("""android-v\d+\.(\d{1,6})""").matchEntire(tag)?.groupValues?.get(1)?.toInt() ?: 0
}

object PriceRule {
    fun txt(x: Double): String = java.math.BigDecimal.valueOf(x).stripTrailingZeros().toPlainString()
    fun hit(price: Double, target: Double, dir: String) = price > 0 && target > 0 && (if (dir == "above") price >= target else price <= target)
}
