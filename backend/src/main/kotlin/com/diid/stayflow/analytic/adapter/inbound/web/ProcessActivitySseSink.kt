package com.diid.stayflow.analytic.adapter.inbound.web

import com.diid.stayflow.analytic.adapter.inbound.web.mapper.response
import com.diid.stayflow.analytic.application.port.outbound.ProcessActivitySink
import com.diid.stayflow.analytic.domain.model.ProcessActivity
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter

/** Owns servlet callbacks, including disconnects occurring before the DiFlow watch is registered. */
internal class ProcessActivitySseSink(
    val emitter: SseEmitter = SseEmitter(30 * 60 * 1000L),
) : ProcessActivitySink {
    private val monitor = Any()
    private var closed = false
    private val closeActions = mutableListOf<() -> Unit>()

    init {
        emitter.onCompletion { disconnected() }
        emitter.onTimeout { disconnected() }
        emitter.onError { disconnected() }
    }

    override fun send(activity: ProcessActivity) =
        synchronized(monitor) {
            check(!closed) { "Stream is closed" }
            emitter.send(SseEmitter.event().name("activity").data(activity.response()))
        }

    /** A comment frame keeps idle proxies from closing the stream and reveals a client that left. */
    override fun keepAlive() =
        synchronized(monitor) {
            check(!closed) { "Stream is closed" }
            emitter.send(SseEmitter.event().comment("keep-alive"))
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
        actions.forEach { it() }
        return true
    }
}
