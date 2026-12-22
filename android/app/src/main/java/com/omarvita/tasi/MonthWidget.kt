package com.omarvita.tasi

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Home-screen widget: this month's actions, exactly the lines the dashboard last sent. */
class MonthWidget : AppWidgetProvider() {
    override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) = update(c)
    companion object {
        fun update(c: Context) {
            val m = AppWidgetManager.getInstance(c); val ids = m.getAppWidgetIds(ComponentName(c, MonthWidget::class.java)); if (ids.isEmpty()) return
            val o = Store.sync(c)?.optJSONObject("month"); val a = o?.optJSONArray("lines")
            val lines = (0 until (a?.length() ?: 0)).map { a!!.getString(it) }
            val v = RemoteViews(c.packageName, R.layout.widget)
            v.setTextViewText(R.id.w_title, "📅 This month" + (o?.optString("when")?.takeIf { it.isNotEmpty() }?.let { " · $it" } ?: ""))
            v.setTextViewText(R.id.w_lines, if (lines.isEmpty()) "Open the dashboard once to fill this." else lines.take(8).joinToString("\n") + if (lines.size > 8) "\n… and ${lines.size - 8} more" else "")
            v.setTextViewText(R.id.w_foot, if (Store.syncAt(c) > 0) "As of " + SimpleDateFormat("d MMM HH:mm", Locale.ENGLISH).format(Date(Store.syncAt(c))) else "")
            v.setOnClickPendingIntent(R.id.w_root, PendingIntent.getActivity(c, 7, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE))
            m.updateAppWidget(ids, v)
        }
    }
}
