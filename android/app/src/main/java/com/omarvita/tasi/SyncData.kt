package com.omarvita.tasi

import org.json.JSONObject
import java.util.Base64

object SyncData {
    /** null unless it is a version-1 list carrying this app's own word (so no web page or other app can plant a list). */
    fun parse(d: String?, token: String): JSONObject? {
        if (d == null || d.length > 200_000 || token.length < 16) return null
        val o = runCatching { JSONObject(String(Base64.getUrlDecoder().decode(d), Charsets.UTF_8)) }.getOrNull() ?: return null
        if (o.optInt("v") != 1 || o.optString("k") != token || o.optJSONObject("prefs") == null) return null
        o.remove("k"); return o
    }
}
