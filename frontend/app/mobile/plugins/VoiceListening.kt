package com.diid.stayflow.foundation

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.uimanager.ViewManager

private fun batteryOptimizationIgnored(context: Context): Boolean =
  Build.VERSION.SDK_INT < Build.VERSION_CODES.M ||
    context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName)

/** The promise of the `start` call of one session. */
internal class PendingStart(val key: String, val promise: Promise)

// All ownership transitions run on Android's main thread.
internal object VoiceListeningOwner {
  var sessionKey: String? = null
  var context: ReactApplicationContext? = null
  var pendingStart: PendingStart? = null
  /** `startForegroundService` calls whose `onStartCommand` has not run yet. */
  var pendingForegroundStarts = 0

  /** The service reached the foreground for [key]; a start of an older session does not settle the newer one. */
  fun resolveStart(key: String?) {
    val pending = pendingStart?.takeIf { it.key == key } ?: return
    pendingStart = null
    pending.promise.resolve(null)
  }

  fun rejectStart(key: String?, code: String, error: Throwable) {
    val pending = pendingStart?.takeIf { it.key == key } ?: return
    pendingStart = null
    pending.promise.reject(code, error)
  }

  /** Whoever is waiting for the service to start, whatever its session, as when the whole React instance goes. */
  fun rejectAnyStart(code: String, message: String) {
    pendingStart?.promise?.reject(code, message)
    pendingStart = null
  }

  /**
   * Android crashes the app if a service started with `startForegroundService` is stopped before it called
   * `startForeground`. While such a start is still pending, the stop is left to the service itself, which stops as
   * soon as it is foreground and finds no session owning it.
   */
  fun stopService(context: Context) {
    if (pendingForegroundStarts == 0) context.stopService(Intent(context, VoiceListeningService::class.java))
  }
}

/** Keeps RN SDK timers active only while the user explicitly owns a listening service.
 * RN supports timeout=0 for long-running playback tasks; this acquires no wake lock.
 * JS task has no work, timers or listeners. Native exclusively owns its completion.
 */
internal object VoiceListeningRuntime {
  private data class Active(val key: String, val context: ReactApplicationContext, val taskId: Int)
  private var active: Active? = null

  fun start(key: String, context: ReactApplicationContext) {
    UiThreadUtil.assertOnUiThread()
    val previous = active
    if (previous != null && previous.key == key && previous.context === context) return
    previous?.let { stop(it.key) }
    check(context.hasActiveReactInstance()) { "Voice runtime is unavailable" }
    val data = Arguments.createMap().apply { putString("sessionKey", key) }
    val taskId = HeadlessJsTaskContext.getInstance(context)
      .startTask(HeadlessJsTaskConfig("VoiceListeningRuntime", data, 0L, true))
    active = Active(key, context, taskId)
  }

  fun stop(key: String) {
    UiThreadUtil.assertOnUiThread()
    val owned = active?.takeIf { it.key == key } ?: return
    active = null
    HeadlessJsTaskContext.getInstance(owned.context).finishTask(owned.taskId)
  }
}

class VoiceListeningModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "VoiceListening"

  @ReactMethod(isBlockingSynchronousMethod = true)
  fun elapsedRealtime(): Double = SystemClock.elapsedRealtime().toDouble()

  @ReactMethod
  fun isBatteryOptimizationIgnored(promise: Promise) {
    try { promise.resolve(batteryOptimizationIgnored(context)) }
    catch (error: Exception) { promise.reject("VOICE_BATTERY_QUERY", error) }
  }

  @ReactMethod
  fun requestBatteryOptimizationExemption(promise: Promise) {
    UiThreadUtil.runOnUiThread {
      try {
        if (!batteryOptimizationIgnored(context)) {
          val activity = checkNotNull(context.currentActivity) { "Open the app to configure voice battery access" }
          activity.startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
            Uri.parse("package:" + context.packageName)))
        }
        // Opening the Android prompt is not an approval. JS re-queries the actual OS state.
        promise.resolve(null)
      } catch (error: Exception) { promise.reject("VOICE_BATTERY_REQUEST", error) }
    }
  }

  @ReactMethod
  fun start(sessionKey: String, copy: ReadableMap, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      try {
        check(batteryOptimizationIgnored(context)) { "Allow unrestricted battery access before joining voice" }
        val intent = Intent(context, VoiceListeningService::class.java)
          .putExtra("sessionKey", sessionKey).putExtra("copy", Arguments.toBundle(copy))
        VoiceListeningOwner.sessionKey?.let { VoiceHeartbeat.stop(it); VoiceListeningRuntime.stop(it) }
        VoiceListeningOwner.rejectAnyStart("VOICE_FOREGROUND_SUPERSEDED", "Voice session was replaced")
        VoiceListeningOwner.pendingStart = PendingStart(sessionKey, promise)
        VoiceListeningOwner.context = context
        VoiceListeningOwner.sessionKey = sessionKey
        VoiceListeningOwner.pendingForegroundStarts++
        try {
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent)
          else context.startService(intent)
        } catch (error: Exception) {
          // The service never received this start, so nothing is waiting for it to become foreground.
          VoiceListeningOwner.pendingForegroundStarts--
          throw error
        }
      } catch (error: Exception) {
        if (VoiceListeningOwner.sessionKey == sessionKey) {
          VoiceListeningOwner.sessionKey = null
          VoiceListeningOwner.pendingStart = null
        }
        promise.reject("VOICE_FOREGROUND_START", error)
      }
    }
  }

  @ReactMethod
  fun stop(sessionKey: String, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      if (VoiceListeningOwner.sessionKey == sessionKey) {
        VoiceHeartbeat.stop(sessionKey)
        VoiceListeningRuntime.stop(sessionKey)
        VoiceListeningOwner.sessionKey = null
        VoiceListeningOwner.rejectAnyStart("VOICE_FOREGROUND_CANCELLED", "Voice session was stopped")
        VoiceListeningOwner.stopService(context)
      }
      promise.resolve(null)
    }
  }

  @ReactMethod
  fun startHeartbeat(sessionKey: String, url: String, accessToken: String, sessionId: String,
    intervalMs: Double, leaseMs: Double, leaseDeadlineMs: Double, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      if (VoiceListeningOwner.sessionKey != sessionKey) {
        promise.reject("VOICE_HEARTBEAT_OWNER", "Voice service does not own this session")
      } else VoiceHeartbeat.start(sessionKey, url, accessToken, sessionId, intervalMs, leaseMs, leaseDeadlineMs, promise)
    }
  }

  // Preserve JS command order through the same main-thread boundary as startHeartbeat.
  @ReactMethod fun stopHeartbeat(sessionKey: String, promise: Promise) {
    UiThreadUtil.runOnUiThread { VoiceHeartbeat.stop(sessionKey, promise) }
  }
  @ReactMethod fun pauseHeartbeat(sessionKey: String, promise: Promise) {
    UiThreadUtil.runOnUiThread { VoiceHeartbeat.pause(sessionKey, promise) }
  }
  @ReactMethod fun resumeHeartbeat(sessionKey: String, accessToken: String, promise: Promise) {
    UiThreadUtil.runOnUiThread { VoiceHeartbeat.resume(sessionKey, accessToken, promise) }
  }
  @ReactMethod fun getHeartbeatFailure(sessionKey: String, promise: Promise) {
    UiThreadUtil.runOnUiThread { VoiceHeartbeat.failure(sessionKey, promise) }
  }

  @ReactMethod fun addListener(eventName: String) = Unit
  @ReactMethod fun removeListeners(count: Double) = Unit

  override fun invalidate() {
    UiThreadUtil.runOnUiThread {
      if (VoiceListeningOwner.context === context) {
        VoiceListeningOwner.sessionKey?.let { VoiceHeartbeat.stop(it); VoiceListeningRuntime.stop(it) }
        VoiceListeningOwner.context = null
        VoiceListeningOwner.rejectAnyStart("VOICE_FOREGROUND_CANCELLED", "React instance was invalidated")
        VoiceListeningOwner.sessionKey = null
        VoiceListeningOwner.stopService(context)
      }
    }
    super.invalidate()
  }
}

class VoiceListeningPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(VoiceListeningModule(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

class VoiceListeningService : Service() {
  private var ownedKey: String? = null
  companion object {
    private const val CHANNEL = "voice-listening"
    private const val NOTIFICATION_ID = 4201
    private const val LEAVE = "com.diid.stayflow.voice.LEAVE"
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val key = intent?.getStringExtra("sessionKey")
    if (intent?.action == LEAVE) return leave(key)
    // Every other start came from startForegroundService: Android requires startForeground within seconds, so it is
    // called for each of them, including one whose session was stopped meanwhile. Such a start then stops itself.
    if (VoiceListeningOwner.pendingForegroundStarts > 0) VoiceListeningOwner.pendingForegroundStarts--
    try {
      goForeground(intent, key)
      if (key == null || key != VoiceListeningOwner.sessionKey) {
        stopWhenUnowned()
        return START_NOT_STICKY
      }
      ownedKey = key
      VoiceListeningRuntime.start(key, checkNotNull(VoiceListeningOwner.context))
      VoiceListeningOwner.resolveStart(key)
    } catch (error: Exception) {
      if (key != null) VoiceListeningRuntime.stop(key)
      // Only this start's own session is told: a newer session waits for the start that belongs to it.
      VoiceListeningOwner.rejectStart(key, "VOICE_FOREGROUND_START", error)
      if (key != null && key == VoiceListeningOwner.sessionKey) VoiceListeningOwner.sessionKey = null
      stopWhenUnowned()
    }
    return START_NOT_STICKY
  }

  /**
   * Puts the service in the foreground. A notification that could not be built is replaced by a bare one, because the
   * service must still be foreground; the failure is rethrown either way so the start is reported as failed. If
   * Android refuses even the bare one the exception carries both refusals and the service is not foreground.
   */
  private fun goForeground(intent: Intent?, key: String?) {
    try {
      startForeground(notification(intent, key))
    } catch (error: Exception) {
      try {
        startForeground(bareNotification())
      } catch (refused: Exception) {
        error.addSuppressed(refused)
      }
      throw error
    }
  }

  /** The notification action: the user asked to leave, which JS carries out while it is alive. */
  private fun leave(key: String?): Int {
    if (key == null || key != VoiceListeningOwner.sessionKey) {
      stopWhenUnowned()
      return START_NOT_STICKY
    }
    VoiceHeartbeat.leave(key)
    val context = VoiceListeningOwner.context
    if (context != null && context.hasActiveReactInstance()) {
      val payload = Arguments.createMap().apply { putString("sessionKey", key) }
      context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit("voiceListeningLeave", payload)
    } else {
      VoiceListeningOwner.sessionKey = null
      stopWhenUnowned()
    }
    return START_NOT_STICKY
  }

  /** Once no session owns the service and no further start is on its way, there is nothing left to keep alive. */
  private fun stopWhenUnowned() {
    if (VoiceListeningOwner.sessionKey == null && VoiceListeningOwner.pendingForegroundStarts == 0) stopSelf()
  }

  private fun startForeground(notification: Notification) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
    } else startForeground(NOTIFICATION_ID, notification)
  }

  private fun createChannel(copy: Bundle?) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    getSystemService(NotificationManager::class.java)
      .createNotificationChannel(NotificationChannel(CHANNEL, text(copy, "channel", "Bộ đàm"), NotificationManager.IMPORTANCE_LOW).apply {
        setSound(null, null)
        enableVibration(false)
        description = text(copy, "description", "Duy trì nghe bộ đàm khi tắt màn hình")
      })
  }

  private fun builder(): Notification.Builder =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(this, CHANNEL)
    else Notification.Builder(this).setPriority(Notification.PRIORITY_LOW)

  // JS sends copy in the in-app language; Vietnamese is the source copy if a field is missing.
  private fun text(copy: Bundle?, name: String, fallback: String) = copy?.getString(name) ?: fallback

  private fun notification(intent: Intent?, key: String?): Notification {
    val copy = intent?.getBundleExtra("copy")
    createChannel(copy)
    val pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    val openIntent = packageManager.getLaunchIntentForPackage(packageName)!!.apply {
      addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    }
    val open = PendingIntent.getActivity(this, 0, openIntent, pendingFlags)
    val leave = PendingIntent.getService(this, 1,
      Intent(this, VoiceListeningService::class.java).setAction(LEAVE).putExtra("sessionKey", key), pendingFlags)
    return builder()
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle(text(copy, "title", "Đang nghe kênh Bộ đàm"))
      .setContentText(text(copy, "text", "Bộ đàm vẫn hoạt động khi tắt màn hình"))
      .setContentIntent(open)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(Notification.CATEGORY_SERVICE)
      .setVisibility(Notification.VISIBILITY_PRIVATE)
      .addAction(Notification.Action.Builder(null, text(copy, "open", "Mở app"), open).build())
      .addAction(Notification.Action.Builder(null, text(copy, "leave", "Rời kênh"), leave).build())
      .build()
  }

  /** What is shown if the full notification could not be built: the service must still be foreground. */
  private fun bareNotification(): Notification {
    createChannel(null)
    return builder()
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle(text(null, "title", "Đang nghe kênh Bộ đàm"))
      .setOngoing(true)
      .build()
  }

  override fun onDestroy() {
    ownedKey?.let { VoiceHeartbeat.stop(it); VoiceListeningRuntime.stop(it) }
    stopForeground(STOP_FOREGROUND_REMOVE)
    super.onDestroy()
  }
}
