package com.omarvita.tasi

import android.Manifest
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsIntent
import com.google.androidbrowserhelper.trusted.LauncherActivity
import com.google.androidbrowserhelper.trusted.TwaLauncher

/**
 * Opens the dashboard in Chrome, so the portfolio, settings and Google sign-in are the ones you already have there. Full screen (Trusted Web
 * Activity) only once the website confirms this app (/.well-known/assetlinks.json, looked up by Checker); until then an ordinary Chrome tab with
 * its address bar, because Chrome shows an error message at every start otherwise.
 */
class MainActivity : LauncherActivity() {
    private val chrome = "com.android.chrome"
    private fun hasChrome() = runCatching { packageManager.getApplicationInfo(chrome, 0).enabled }.getOrDefault(false)
    private fun mayAsk() = Build.VERSION.SDK_INT >= 33 && Store.refused(this) < 2 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    override fun shouldLaunchImmediately() = !mayAsk()
    override fun onCreate(b: Bundle?) {
        val ask = mayAsk()
        super.onCreate(b)
        CheckWorker.schedule(this)
        if (ask) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
    }
    override fun onRequestPermissionsResult(code: Int, p: Array<out String>, r: IntArray) { super.onRequestPermissionsResult(code, p, r); if (r.isNotEmpty() && r[0] != PackageManager.PERMISSION_GRANTED) Store.addRefused(this); launchTwa() }
    override fun createTwaLauncher(): TwaLauncher = if (hasChrome()) TwaLauncher(this, chrome) else super.createTwaLauncher()
    override fun launchTwa() {
        if (Store.linked(this)) { super.launchTwa(); return }
        val bar = CustomTabColorSchemeParams.Builder().setToolbarColor(getColor(R.color.bar)).setNavigationBarColor(getColor(R.color.bar)).build()
        val t = CustomTabsIntent.Builder().setDefaultColorSchemeParams(bar).setColorScheme(CustomTabsIntent.COLOR_SCHEME_DARK).setShowTitle(true).setShareState(CustomTabsIntent.SHARE_STATE_OFF).build()
        if (hasChrome()) t.intent.setPackage(chrome)
        t.launchUrl(this, launchingUrl); finish()
    }
    /** The part after # never leaves the phone: it tells the dashboard that this app is here and gives it the word for sending its list. */
    override fun getLaunchingUrl(): Uri {
        val u = intent?.data; val base = getString(R.string.base_url)
        if (u != null && u.toString().startsWith(base)) return u
        return Uri.parse("${base}TASI_Dashboard.html?source=android#app=${Store.token(this)}&v=${Checker.version(this)}")
    }
}
