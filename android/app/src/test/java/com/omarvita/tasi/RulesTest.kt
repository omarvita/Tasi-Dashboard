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
    @Test fun releaseNumber() { assertEquals(14, Release.number("android-v1.14")); assertEquals(0, Release.number("v1.14")); assertEquals(0, Release.number("")); assertEquals(0, Release.number("android-v1.x")) }
    @Test fun numbersAndWidgetText() {
        assertEquals("25", PriceRule.txt(25.0)); assertEquals("24.5", PriceRule.txt(24.5)); assertEquals("0.07", PriceRule.txt(0.07))
        val l = listOf("a", "b", "c", "d", "e"); assertEquals("a\nb\nc\nd\ne", MonthWidget.text(l, 5)); assertEquals("a\nb\n… and 3 more", MonthWidget.text(l, 3)); assertEquals("a\n… and 4 more", MonthWidget.text(l, 1))
        assertEquals(4, MonthWidget.fit(0)); assertEquals(6, MonthWidget.fit(190)); assertEquals(1, MonthWidget.fit(40))
    }
    @Test fun listNeedsTheWord() {
        val ok = """{"v":1,"k":"$tok","prefs":{"myTickers":["2222.SR"]},"month":{"lines":["🟢 Buy «x»"]}}"""
        val o = SyncData.parse(enc(ok), tok); assertNotNull(o)
        assertEquals("🟢 Buy «x»", o!!.getJSONObject("month").getJSONArray("lines").getString(0)); assertFalse(o.has("k"))
        assertNull(SyncData.parse(enc(ok), "another-word-another-word")); assertNull(SyncData.parse(enc(ok.replace("\"v\":1", "\"v\":2")), tok))
        assertNull(SyncData.parse(enc("""{"v":1,"k":"$tok"}"""), tok)); assertNull(SyncData.parse("%%%", tok)); assertNull(SyncData.parse(null, tok)); assertNull(SyncData.parse(enc("""{"v":1,"k":"","prefs":{}}"""), ""))
    }
}
