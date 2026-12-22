package com.omarvita.tasi

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.app.NotificationCompat

object Notes {
    private const val CH = "alerts"
    fun allowed(c: Context) = c.getSystemService(NotificationManager::class.java).areNotificationsEnabled()
    fun show(c: Context, title: String, body: String, tag: String, url: String, download: Boolean = false) {
        val m = c.getSystemService(NotificationManager::class.java)
        m.createNotificationChannel(NotificationChannel(CH, "Stock alerts", NotificationManager.IMPORTANCE_DEFAULT))
        val tap = PendingIntent.getActivity(c, tag.hashCode(), if (download) Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) else Intent(Intent.ACTION_VIEW, Uri.parse(url), c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        // its own group each: Android otherwise folds them into one bundle whose tap only opens the start page
        m.notify(tag, 1, NotificationCompat.Builder(c, CH).setSmallIcon(R.drawable.ic_note).setContentTitle(title).setContentText(body).setStyle(NotificationCompat.BigTextStyle().bigText(body)).setContentIntent(tap).setAutoCancel(true).setGroup(tag).build())
    }
}
