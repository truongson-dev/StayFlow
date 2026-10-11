package com.diid.stayflow.communication.adapter.inbound.web

import com.diid.stayflow.communication.application.port.outbound.CommunicationStreamSink
import com.diid.stayflow.communication.application.result.CommunicationStreamEvent
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter

/** Owns servlet callbacks, including disconnects occurring before application registration. */
internal class CommunicationSseSink(
    val emitter: SseEmitter = SseEmitter(30 * 60 * 1000L),
) : CommunicationStreamSink {
    private val monitor = Any()
    private var closed = false
    private val closeActions = mutableListOf<() -> Unit>()

    init {
        emitter.onCompletion { disconnected() }
        emitter.onTimeout { disconnected() }
        emitter.onError { disconnected() }
    }

    // Next's compression and nginx buffering would otherwise hold small chat events back.
    fun stream(): ResponseEntity<SseEmitter> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore().noTransform())
            .header("X-Accel-Buffering", "no")
            .body(emitter)

    override fun send(event: CommunicationStreamEvent) =
        synchronized(monitor) {
            check(!closed) { "Stream is closed" }
            emitter.send(SseEmitter.event().name("resync").data(mapOf("channelId" to event.channelId)))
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
