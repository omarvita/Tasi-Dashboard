package com.omarvita.tasi

import android.Manifest
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import com.google.androidbrowserhelper.trusted.LauncherActivity

/** Opens the dashboard in Chrome, so the portfolio, settings and Google sign-in are the ones you already have there. */
class MainActivity : LauncherActivity() {
    private fun mayAsk() = Build.VERSION.SDK_INT >= 33 && !Store.asked(this) && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    override fun shouldLaunchImmediately() = !mayAsk()
    override fun onCreate(b: Bundle?) {
        val ask = mayAsk()
        super.onCreate(b)
        CheckWorker.schedule(this)
        if (ask) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
    }
    override fun onRequestPermissionsResult(code: Int, p: Array<out String>, r: IntArray) { super.onRequestPermissionsResult(code, p, r); Store.setAsked(this); launchTwa() }
    /** The part after # never leaves the phone: it tells the dashboard that this app is here and gives it the word for sending its list. */
    override fun getLaunchingUrl(): Uri {
        val u = intent?.data; val base = getString(R.string.base_url)
        if (u != null && u.toString().startsWith(base)) return u
        return Uri.parse("${base}TASI_Dashboard.html?source=android#app=${Store.token(this)}")
    }
}
