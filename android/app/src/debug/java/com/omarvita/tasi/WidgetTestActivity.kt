package com.omarvita.tasi

import android.app.Activity
import android.appwidget.AppWidgetHost
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.os.Bundle
import android.view.Gravity
import android.widget.FrameLayout

/** Test build only: puts the real widget on a plain screen, the way a home screen does. */
class WidgetTestActivity : Activity() {
    private lateinit var host: AppWidgetHost
    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        host = AppWidgetHost(this, 77); val m = AppWidgetManager.getInstance(this); val id = host.allocateAppWidgetId()
        check(m.bindAppWidgetIdIfAllowed(id, ComponentName(this, MonthWidget::class.java))) { "widget not allowed" }
        val d = resources.displayMetrics.density
        m.updateAppWidgetOptions(id, Bundle().apply { putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 190) })
        val v = host.createView(applicationContext, id, m.getAppWidgetInfo(id))
        setContentView(FrameLayout(this).apply { addView(v, FrameLayout.LayoutParams((360 * d).toInt(), (190 * d).toInt(), Gravity.CENTER)) })
        MonthWidget.update(this)
    }
    override fun onStart() { super.onStart(); host.startListening() }
    override fun onStop() { super.onStop(); host.stopListening() }
}
