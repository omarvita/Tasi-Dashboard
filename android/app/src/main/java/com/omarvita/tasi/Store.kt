package com.omarvita.tasi

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.SecureRandom

/** Everything the app keeps: on this phone only, in the app's private storage (never backed up, never sent anywhere). */
object Store {
    private fun p(c: Context) = c.getSharedPreferences("tasi", Context.MODE_PRIVATE)

    /** Random word the app gives the dashboard when it opens it; a list is only accepted together with this word. */
    fun token(c: Context): String = p(c).getString("token", null) ?: run {
        val b = ByteArray(18).also { SecureRandom().nextBytes(it) }
        android.util.Base64.encodeToString(b, android.util.Base64.URL_SAFE or android.util.Base64.NO_WRAP).also { p(c).edit().putString("token", it).apply() }
    }

    /** What the dashboard sent: { prefs, price: { ticker: { target, dir } }, month: { title, lines }, t } */
    fun sync(c: Context): JSONObject? = p(c).getString("sync", null)?.let { runCatching { JSONObject(it) }.getOrNull() }
    fun setSync(c: Context, o: JSONObject) = p(c).edit().putString("sync", o.toString()).putLong("syncAt", System.currentTimeMillis()).apply()
    fun syncAt(c: Context) = p(c).getLong("syncAt", 0)

    /** The website confirms this app → it may open full screen, without the address bar. */
    fun linked(c: Context) = p(c).getBoolean("linked", false)
    fun setLinked(c: Context, b: Boolean) = p(c).edit().putBoolean("linked", b).apply()

    /** Newest published version of this app (0 = not looked up yet), when it was looked up, and the version already announced. */
    fun latest(c: Context) = p(c).getInt("latest", 0)
    fun latestAt(c: Context) = p(c).getLong("latestAt", 0)
    fun setLatest(c: Context, n: Int) = p(c).edit().putInt("latest", n).putLong("latestAt", System.currentTimeMillis()).apply()
    fun announced(c: Context) = p(c).getInt("announced", 0)
    fun setAnnounced(c: Context, n: Int) = p(c).edit().putInt("announced", n).apply()

    /** How often the permission question was really answered with no (an interrupted question does not count). */
    fun refused(c: Context) = p(c).getInt("refused", 0)
    fun addRefused(c: Context) = p(c).edit().putInt("refused", refused(c) + 1).apply()

    fun status(c: Context): String = p(c).getString("status", "") ?: ""
    fun statusAt(c: Context) = p(c).getLong("statusAt", 0)
    fun setStatus(c: Context, s: String) = p(c).edit().putString("status", s).putLong("statusAt", System.currentTimeMillis()).apply()

    fun fired(c: Context): MutableSet<String> = HashSet(p(c).getStringSet("fired", emptySet()) ?: emptySet())
    fun setFired(c: Context, s: Set<String>) = p(c).edit().putStringSet("fired", s).apply()

    /** Recent alerts (at most 60), so a price hovering around a line is not reported again and again. */
    fun log(c: Context): JSONArray = runCatching { JSONArray(p(c).getString("log", "[]")) }.getOrDefault(JSONArray())
    fun addLog(c: Context, a: JSONArray) {
        val o = JSONArray(); for (i in 0 until a.length()) o.put(a.get(i))
        val old = log(c); for (i in 0 until minOf(old.length(), 60 - o.length())) o.put(old.get(i))
        p(c).edit().putString("log", o.toString()).apply()
    }

    fun snapFile(c: Context) = File(c.filesDir, "snap.json")
}
