package com.omarvita.tasi

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle

/** Invisible: receives the alert list the dashboard hands over (tasiapp://sync?d=…) and closes at once. */
class SyncActivity : Activity() {
    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        runCatching { handle(intent?.data) }
        finish(); @Suppress("DEPRECATION") overridePendingTransition(0, 0)
    }
    private fun handle(u: Uri?) {
        if (u == null) return
        if (u.host == "status") { startActivity(Intent(this, StatusActivity::class.java)); return }
        val o = SyncData.parse(u.getQueryParameter("d"), Store.token(this)) ?: return
        val first = Store.sync(this) == null
        Store.setSync(this, o); MonthWidget.update(this); CheckWorker.schedule(this)
        if (first) CheckWorker.now(this)
    }
}
