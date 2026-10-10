package com.diid.stayflow.guest.adapter.inbound.web

import com.diid.stayflow.guest.adapter.inbound.web.mapper.checkinHandoffResponse
import com.diid.stayflow.guest.application.port.outbound.CheckinHandoffSink
import com.diid.stayflow.guest.application.result.CheckinHandoffResult
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter

internal class CheckinHandoffSseSink(
    private val accommodationId: String,
) : CheckinHandoffSink {
    val emitter = SseEmitter(30 * 60 * 1000L)
    private val monitor = Any()
    private var closed = false
    private val closeActions = mutableListOf<() -> Unit>()

    init {
        emitter.onCompletion { disconnected() }
        emitter.onTimeout { disconnected() }
        emitter.onError { disconnected() }
    }

    fun stream(): ResponseEntity<SseEmitter> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore().noTransform())
            .header("X-Accel-Buffering", "no")
            .body(emitter)

    override fun send(event: CheckinHandoffResult) =
        synchronized(monitor) {
            check(!closed) { "Stream is closed" }
            emitter.send(
                SseEmitter
                    .event()
                    .id(event.id)
                    .name("checkin-group")
                    .data(event.checkinHandoffResponse()),
            )
        }

    override fun pulse(ready: Boolean) =
        synchronized(monitor) {
            check(!closed) { "Stream is closed" }
            emitter.send(SseEmitter.event().name(if (ready) "ready" else "ping").data(mapOf("accommodationId" to accommodationId)))
        }

    override fun onClose(action: () -> Unit) {
        val immediate =
            synchronized(monitor) {
                if (closed) {
                    true
                } else {
                    closeActions.add(action)
                    false
                }
            }
        if (immediate) action()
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
        actions.forEach { it() }
        return true
    }
}
