package com.omarvita.tasi

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.widget.RemoteViews
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Home-screen widget: this month's actions, exactly the lines the dashboard last sent. */
class MonthWidget : AppWidgetProvider() {
    override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) = update(c)
    override fun onAppWidgetOptionsChanged(c: Context, m: AppWidgetManager, id: Int, o: Bundle) = update(c)
    companion object {
        /** Whole lines that fit into a widget of this height (dp); 0 = not known yet. */
        fun fit(heightDp: Int) = if (heightDp <= 0) 4 else ((heightDp - 66) / 19).coerceIn(1, 20)
        /** Never cuts silently: when lines are left out the last one says how many. */
        fun text(lines: List<String>, room: Int) = if (lines.size <= room) lines.joinToString("\n") else (lines.take(maxOf(1, room - 1)) + "… and ${lines.size - maxOf(1, room - 1)} more").joinToString("\n")

        fun update(c: Context) {
            val m = AppWidgetManager.getInstance(c)
            val o = Store.sync(c)?.optJSONObject("month"); val a = o?.optJSONArray("lines")
            val lines = (0 until (a?.length() ?: 0)).map { a!!.getString(it) }
            for (id in m.getAppWidgetIds(ComponentName(c, MonthWidget::class.java))) {
                val v = RemoteViews(c.packageName, R.layout.widget)
                v.setTextViewText(R.id.w_title, "📅 This month" + (o?.optString("when")?.takeIf { it.isNotEmpty() }?.let { " · $it" } ?: ""))
                v.setTextViewText(R.id.w_lines, if (lines.isEmpty()) "Open the dashboard once to fill this." else text(lines, fit(m.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT))))
                v.setTextViewText(R.id.w_foot, if (!Notes.allowed(c)) "🔕 Alerts are switched off for this app" else if (Store.syncAt(c) > 0) "As of " + SimpleDateFormat("d MMM HH:mm", Locale.ENGLISH).format(Date(Store.syncAt(c))) else "")
                v.setOnClickPendingIntent(R.id.w_root, PendingIntent.getActivity(c, 7, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE))
                m.updateAppWidget(id, v)
            }
        }
    }
}
