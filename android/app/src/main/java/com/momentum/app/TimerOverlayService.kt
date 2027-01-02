package com.momentum.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.TextView
import androidx.core.app.NotificationCompat
import kotlin.math.abs
import kotlin.math.max

class TimerOverlayService : Service() {

    companion object {
        const val ACTION_UPDATE = "com.momentum.app.TIMER_UPDATE"
        const val ACTION_STOP = "com.momentum.app.TIMER_STOP"
        const val ACTION_TOGGLE_FROM_OVERLAY = "com.momentum.app.TIMER_TOGGLE"
        const val CHANNEL_ID = "momentum_timer_overlay"
        const val NOTIF_ID = 4102

        const val EXTRA_STATUS = "status"
        const val EXTRA_MODE = "mode"
        const val EXTRA_SUBJECT = "subject"
        const val EXTRA_BASE_SEC = "baseSec"
        const val EXTRA_TARGET_SEC = "targetSec"
        const val EXTRA_LAST_RESUMED = "lastResumedAt"

        var onTimerActionFromOverlay: ((String) -> Unit)? = null
    }

    private var windowManager: WindowManager? = null
    private var overlayView: View? = null
    private var layoutParams: WindowManager.LayoutParams? = null
    private val handler = Handler(Looper.getMainLooper())

    private var status: String = "IDLE"
    private var mode: String = "POMODORO"
    private var subject: String = "Study"
    private var baseSec: Long = 0L
    private var targetSec: Long = 1500L
    private var lastResumedMs: Long = 0L

    private val tickRunnable = object : Runnable {
        override fun run() {
            updateClockText()
            if (status == "RUNNING") {
                handler.postDelayed(this, 1000L)
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        createChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }

        if (intent?.action == ACTION_UPDATE) {
            status = intent.getStringExtra(EXTRA_STATUS) ?: "IDLE"
            mode = intent.getStringExtra(EXTRA_MODE) ?: "POMODORO"
            subject = intent.getStringExtra(EXTRA_SUBJECT) ?: "Study"
            baseSec = intent.getLongExtra(EXTRA_BASE_SEC, 0L)
            targetSec = intent.getLongExtra(EXTRA_TARGET_SEC, 1500L)
            lastResumedMs = intent.getLongExtra(EXTRA_LAST_RESUMED, 0L)
        }

        if (status == "IDLE") {
            stopSelf()
            return START_NOT_STICKY
        }

        if (!Settings.canDrawOverlays(this)) {
            stopSelf()
            return START_NOT_STICKY
        }

        startForegroundCompat()
        ensureOverlayAttached()
        updateClockText()

        handler.removeCallbacks(tickRunnable)
        if (status == "RUNNING") {
            handler.postDelayed(tickRunnable, 1000L)
        }

        return START_STICKY
    }

    private fun startForegroundCompat() {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pi = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notif: Notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_momentum_logo)
            .setContentTitle("Momentum Study Timer")
            .setContentText("$subject · ${formatClock(computeDisplaySeconds())}")
            .setOngoing(true)
            .setSilent(true)
            .setContentIntent(pi)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIF_ID, notif)
        }
    }

    private fun ensureOverlayAttached() {
        if (overlayView != null) return
        val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        windowManager = wm

        val view = LayoutInflater.from(this).inflate(R.layout.overlay_timer, null)
        val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val lp = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT,
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = 28
            y = 220
        }

        var initialX = 0
        var initialY = 0
        var touchX = 0f
        var touchY = 0f
        var moved = false

        val dragListener = View.OnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = lp.x
                    initialY = lp.y
                    touchX = event.rawX
                    touchY = event.rawY
                    moved = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = (event.rawX - touchX).toInt()
                    val dy = (event.rawY - touchY).toInt()
                    if (abs(dx) > 6 || abs(dy) > 6) moved = true
                    lp.x = initialX + dx
                    lp.y = initialY + dy
                    wm.updateViewLayout(view, lp)
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (!moved) {
                        val openIntent = Intent(this, MainActivity::class.java).apply {
                            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                        }
                        startActivity(openIntent)
                    }
                    true
                }
                else -> false
            }
        }

        view.setOnTouchListener(dragListener)
        view.findViewById<View>(R.id.overlayTapOpen)?.setOnTouchListener(dragListener)

        view.findViewById<TextView>(R.id.overlayToggleBtn)?.setOnClickListener {
            val action = if (status == "RUNNING") "pause" else "resume"
            onTimerActionFromOverlay?.invoke(action)
        }

        view.findViewById<TextView>(R.id.overlayCloseBtn)?.setOnClickListener {
            stopSelf()
        }

        overlayView = view
        layoutParams = lp
        wm.addView(view, lp)
    }

    private fun computeDisplaySeconds(): Long {
        val liveDelta = if (status == "RUNNING" && lastResumedMs > 0L) {
            max(0L, (System.currentTimeMillis() - lastResumedMs) / 1000L)
        } else {
            0L
        }
        val elapsed = baseSec + liveDelta
        return if (mode == "STOPWATCH") elapsed else max(0L, targetSec - elapsed)
    }

    private fun formatClock(totalSec: Long): String {
        val s = max(0L, totalSec)
        val h = s / 3600L
        val m = (s % 3600L) / 60L
        val r = s % 60L
        return if (h > 0) {
            String.format("%02d:%02d:%02d", h, m, r)
        } else {
            String.format("%02d:%02d", m, r)
        }
    }

    private fun updateClockText() {
        val view = overlayView ?: return
        val formatted = formatClock(computeDisplaySeconds())
        view.findViewById<TextView>(R.id.overlaySubject)?.text = subject.ifBlank { "Study" }
        view.findViewById<TextView>(R.id.overlayClock)?.text = formatted
        view.findViewById<TextView>(R.id.overlayToggleBtn)?.text =
            if (status == "RUNNING") "II" else "▶"
        val dot = view.findViewById<View>(R.id.overlayDot)
        (dot?.background as? GradientDrawable)?.setColor(
            if (status == "RUNNING") 0xFF6EE7B7.toInt() else 0xFFE6CFA8.toInt(),
        )
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val ch = NotificationChannel(
                CHANNEL_ID,
                getString(R.string.notif_channel_timer),
                NotificationManager.IMPORTANCE_LOW,
            ).apply {
                description = "Active floating study timer overlay"
                setShowBadge(false)
            }
            nm.createNotificationChannel(ch)
        }
    }

    override fun onDestroy() {
        handler.removeCallbacks(tickRunnable)
        overlayView?.let { v ->
            try {
                windowManager?.removeView(v)
            } catch (_: Exception) {
            }
        }
        overlayView = null
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
