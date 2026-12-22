package com.omarvita.tasi

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Base64

class RulesTest {
    private val tok = "abcdefghijklmnopqrstuvwx"
    private fun enc(s: String) = Base64.getUrlEncoder().withoutPadding().encodeToString(s.toByteArray())

    @Test fun priceRule() {
        assertTrue(PriceRule.hit(30.0, 30.0, "below")); assertTrue(PriceRule.hit(29.9, 30.0, "below")); assertFalse(PriceRule.hit(30.1, 30.0, "below"))
        assertTrue(PriceRule.hit(30.0, 30.0, "above")); assertFalse(PriceRule.hit(29.9, 30.0, "above"))
        assertFalse(PriceRule.hit(0.0, 30.0, "below")); assertFalse(PriceRule.hit(30.0, Double.NaN, "below"))
    }
    @Test fun listNeedsTheWord() {
        val ok = """{"v":1,"k":"$tok","prefs":{"myTickers":["2222.SR"]},"month":{"lines":["🟢 Buy «x»"]}}"""
        val o = SyncData.parse(enc(ok), tok); assertNotNull(o)
        assertEquals("🟢 Buy «x»", o!!.getJSONObject("month").getJSONArray("lines").getString(0)); assertFalse(o.has("k"))
        assertNull(SyncData.parse(enc(ok), "another-word-another-word")); assertNull(SyncData.parse(enc(ok.replace("\"v\":1", "\"v\":2")), tok))
        assertNull(SyncData.parse(enc("""{"v":1,"k":"$tok"}"""), tok)); assertNull(SyncData.parse("%%%", tok)); assertNull(SyncData.parse(null, tok)); assertNull(SyncData.parse(enc("""{"v":1,"k":"","prefs":{}}"""), ""))
    }
}
