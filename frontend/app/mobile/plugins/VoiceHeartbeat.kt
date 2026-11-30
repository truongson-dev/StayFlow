package com.diid.stayflow.foundation

import android.os.SystemClock
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import okhttp3.Call
import okhttp3.Callback
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/** Owns the single heartbeat loop in foreground and background. No credentials persist to disk. */
internal object VoiceHeartbeat {
  private val executor = Executors.newSingleThreadScheduledExecutor { task ->
    Thread(task, "voice-heartbeat").apply { isDaemon = true }
  }
  // OkHttp is already exported by React Native. No redirects or hidden request retries with credentials.
  private val http = OkHttpClient.Builder().callTimeout(3, TimeUnit.SECONDS)
    .followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false).build()
  private class Session(
    val key: String, val url: String, var token: String, val id: String,
    val interval: Long, val lease: Long, var expiresAt: Long,
  ) {
    var timer: ScheduledFuture<*>? = null
    var call: Call? = null
    var paused = false
    val pauseWaiters = mutableListOf<Promise>()
    var failure: Failure? = null
    val retry = VoiceHeartbeatRetry()
  }
  private data class Failure(val key: String, val message: String, val status: Int? = null, val reason: String = "failure") {
    fun payload(): WritableMap = Arguments.createMap().apply {
      putString("sessionKey", key); putString("message", message); putString("reason", reason)
      status?.let { putInt("status", it) }
    }
  }
  private var current: Session? = null

  fun start(key: String, url: String, token: String, id: String, interval: Double, lease: Double, leaseDeadlineMs: Double, promise: Promise) {
    executor.execute {
      try {
        require(token.isNotBlank() && id.isNotBlank() && interval.isFinite() && lease.isFinite() && leaseDeadlineMs.isFinite() && interval >= 1 && interval < lease)
        val request = Request.Builder().url(url).build()
        require(request.url.scheme in listOf("http", "https") && request.url.username.isEmpty() && request.url.password.isEmpty())
        require(request.url.pathSegments.takeLast(3) == listOf("sessions", id, "heartbeat") && request.url.query == null && request.url.fragment == null)
        val session = Session(key, url, token, id, interval.toLong(), lease.toLong(), leaseDeadlineMs.toLong())
        val remainingLease = session.expiresAt - SystemClock.elapsedRealtime()
        require(remainingLease > 0 && remainingLease <= session.lease) { "Invalid or expired voice lease deadline" }
        current?.let(::dispose)
        current = session
        schedule(session, 0)
        promise.resolve(null)
      } catch (error: Exception) { promise.reject("VOICE_HEARTBEAT_START", error) }
    }
  }

  fun stop(key: String, promise: Promise? = null) {
    executor.execute {
      current?.takeIf { it.key == key }?.let { dispose(it); current = null }
      promise?.resolve(null)
    }
  }

  fun pause(key: String, promise: Promise) {
    executor.execute {
      val session = current?.takeIf { it.key == key }
      if (session == null) { promise.resolve(null); return@execute }
      session.paused = true
      schedule(session)
      // Drain the bounded in-flight request before JS rotates credentials server-side.
      if (session.call == null) promise.resolve(null) else session.pauseWaiters.add(promise)
    }
  }

  fun resume(key: String, token: String, promise: Promise) {
    executor.execute {
      val session = current?.takeIf { it.key == key }
      if (session != null && session.failure == null) {
        if (token.isBlank()) { promise.reject("VOICE_HEARTBEAT_TOKEN", "Missing access credential"); return@execute }
        session.token = token
        session.paused = false
        if (session.call == null) schedule(session, session.retry.remainingDelay(SystemClock.elapsedRealtime()))
      }
      promise.resolve(null)
    }
  }

  fun failure(key: String, promise: Promise) {
    executor.execute { promise.resolve(current?.takeIf { it.key == key }?.failure?.payload()) }
  }

  fun leave(key: String) {
    executor.execute {
      current?.takeIf { it.key == key }?.let { session ->
        if (session.failure == null) {
          session.failure = Failure(key, "Voice channel left", reason = "leave")
          session.timer?.cancel(false); session.timer = null
          session.call?.cancel(); session.call = null
          bestEffortLeave(session)
          session.token = ""
          finishPause(session)
        }
      }
    }
  }

  private fun dispose(session: Session) {
    session.timer?.cancel(false); session.timer = null
    session.call?.cancel(); session.call = null
    session.token = ""
    finishPause(session)
  }

  private fun finishPause(session: Session) {
    session.pauseWaiters.forEach { it.resolve(null) }; session.pauseWaiters.clear()
  }

  private fun schedule(session: Session, delay: Long = session.interval) {
    session.timer?.cancel(false)
    if (current !== session || session.failure != null) return
    if (session.paused) {
      // A suspended JS refresh must not leave the native lease paused indefinitely.
      val remaining = (session.expiresAt - SystemClock.elapsedRealtime()).coerceAtLeast(0)
      session.timer = executor.schedule({
        if (current === session && session.paused) fail(session, "Voice session lease expired during credential rotation")
      }, remaining, TimeUnit.MILLISECONDS)
    } else {
      val remaining = (session.expiresAt - SystemClock.elapsedRealtime()).coerceAtLeast(0)
      session.timer = executor.schedule({ beat(session) }, delay.coerceAtMost(remaining), TimeUnit.MILLISECONDS)
    }
  }

  private fun beat(session: Session) {
    session.timer = null
    if (current !== session || session.paused || session.failure != null) return
    if (SystemClock.elapsedRealtime() >= session.expiresAt) { fail(session, "Voice session lease expired"); return }
    UiThreadUtil.runOnUiThread {
      val context = VoiceListeningOwner.context
      if (VoiceListeningOwner.sessionKey == session.key && context != null && context.hasActiveReactInstance()) {
        val payload = Arguments.createMap().apply { putString("sessionKey", session.key) }
        context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
          .emit("voiceListeningCredentialCheck", payload)
      }
    }
    val requestStartedAt = SystemClock.elapsedRealtime()
    val remainingLease = session.expiresAt - requestStartedAt
    if (remainingLease <= 0) { fail(session, "Voice session lease expired"); return }
    val call = http.newCall(Request.Builder().url(session.url).post(ByteArray(0).toRequestBody(null))
      .header("Authorization", "Bearer " + session.token).header("Accept", "application/json").build())
    call.timeout().timeout(remainingLease.coerceAtMost(3000), TimeUnit.MILLISECONDS)
    session.call = call
    call.enqueue(object : Callback {
      override fun onFailure(call: Call, error: IOException) {
        executor.execute {
          if (current !== session || session.call !== call) return@execute
          session.call = null
          retryOrFail(session)
          finishPause(session)
        }
      }
      override fun onResponse(call: Call, response: Response) {
        // Consume/close on OkHttp's worker; serialize state changes on our scheduler.
        val status = response.code
        val retryAfter = response.header("Retry-After")
        var readFailed = false
        var invalidBody = false
        val body = try { response.use { it.body?.string() ?: "" } }
          catch (_: IOException) { readFailed = true; "" }
          catch (_: Exception) { invalidBody = true; "" }
        executor.execute {
          if (current !== session || session.call !== call) return@execute
          session.call = null
          try {
            if (invalidBody && status in 200..299) {
              fail(session, "Unexpected voice heartbeat response")
            } else if (readFailed && status in 200..299) {
              retryOrFail(session)
            } else if (status !in 200..299) {
              val json = try { JSONObject(body) } catch (_: Exception) { null }
              val message = json?.optString("detail")?.takeIf { it.isNotBlank() }
                ?: json?.optString("message")?.takeIf { it.isNotBlank() } ?: "Voice heartbeat API request failed"
              if (VoiceHeartbeatRetry.isTransient(status)) retryOrFail(session, status, retryAfter)
              else fail(session, message.take(2048), status)
            } else {
              val json = JSONObject(body)
              require(json.getString("id") == session.id && json.has("leftAt")) { "Unexpected voice heartbeat response" }
              require(json.isNull("leftAt")) { "Voice session closed" }
              val renewedDeadline = requestStartedAt + session.lease
              val receivedAt = SystemClock.elapsedRealtime()
              require(receivedAt < session.expiresAt && receivedAt < renewedDeadline) { "Voice session lease expired" }
              session.expiresAt = renewedDeadline
              session.retry.reset()
              schedule(session)
            }
          } catch (_: Exception) { fail(session, "Unexpected or closed voice heartbeat response") }
          finishPause(session)
        }
      }
    })
  }

  private fun retryOrFail(session: Session, status: Int? = null, retryAfter: String? = null) {
    if (current !== session || session.failure != null) return
    val now = SystemClock.elapsedRealtime()
    if (now >= session.expiresAt) {
      fail(session, "Voice session lease expired", status)
      return
    }
    schedule(session, session.retry.plan(now, session.expiresAt, retryAfter))
  }

  private fun fail(session: Session, message: String, status: Int? = null) {
    if (current !== session || session.failure != null) return
    val failure = Failure(session.key, message, status)
    session.failure = failure
    session.timer?.cancel(false); session.timer = null
    bestEffortLeave(session)
    session.token = ""
    UiThreadUtil.runOnUiThread {
      val context = VoiceListeningOwner.context
      if (VoiceListeningOwner.sessionKey == session.key && context != null && context.hasActiveReactInstance()) {
        context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
          .emit("voiceListeningHeartbeatFailed", failure.payload())
      }
    }
  }

  private fun bestEffortLeave(session: Session) {
    if (session.token.isBlank()) return
    val request = Request.Builder().url(session.url.removeSuffix("/heartbeat") + "/leave")
      .post(ByteArray(0).toRequestBody(null)).header("Authorization", "Bearer " + session.token)
      .header("Accept", "application/json").build()
    http.newCall(request).enqueue(object : Callback {
      override fun onFailure(call: Call, error: IOException) = Unit
      override fun onResponse(call: Call, response: Response) { response.close() }
    })
  }
}
