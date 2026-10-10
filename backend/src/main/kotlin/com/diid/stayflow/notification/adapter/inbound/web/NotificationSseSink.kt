package com.diid.stayflow.notification.adapter.inbound.web

import com.diid.stayflow.notification.application.port.outbound.NotificationStreamSink
import com.diid.stayflow.notification.application.result.NotificationStreamEvent
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter

/** Owns servlet callbacks, including disconnects occurring before application registration. */
internal class NotificationSseSink(
    val emitter: SseEmitter = SseEmitter(30 * 60 * 1000L),
) : NotificationStreamSink {
    private val monitor = Any()
    private var closed = false
    private val closeActions = mutableListOf<() -> Unit>()

    init {
        emitter.onCompletion { disconnected() }
        emitter.onTimeout { disconnected() }
        emitter.onError { disconnected() }
    }

    // A compressing or buffering proxy (the Console's Next server, nginx) would otherwise hold events back.
    fun stream(): ResponseEntity<SseEmitter> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore().noTransform())
            .header("X-Accel-Buffering", "no")
            .body(emitter)

    override fun send(event: NotificationStreamEvent) =
        synchronized(monitor) {
            check(!closed) { "Stream is closed" }
            // The key names the inbox owner: staffId for staff, ownerId for an Owner, adminId for an Admin, agencyId for an Agency.
            val key =
                when (event.audience) {
                    "OWNER" -> "ownerId"
                    "ADMIN" -> "adminId"
                    "AGENCY" -> "agencyId"
                    else -> "staffId"
                }
            emitter.send(SseEmitter.event().name("resync").data(mapOf(key to event.recipientId)))
        }

    override fun onClose(action: () -> Unit) {
        val invokeNow =
            synchronized(monitor) {
                if (closed) {
                    true
                } else {
                    closeActions.add(action)
                    false
                }
            }
        if (invokeNow) action()
    }

    override fun close() {
        if (disconnected()) emitter.complete()
    }

    private fun disconnected(): Boolean {
        val actions =
            synchronized(monitor) {
                if (closed) return false
                closed = true
                closeActions.toList().also { closeActions.clear() }
            }
        // Invoke outside the transport monitor: registry sends hold a separate per-subscription lock.
        actions.forEach { it() }
        return true
    }
}
