package com.diid.stayflow.notification.adapter.outbound.realtime

import com.diid.stayflow.notification.application.port.outbound.NotificationStreamPublisher
import com.diid.stayflow.notification.application.port.outbound.NotificationStreamSink
import com.diid.stayflow.notification.application.port.outbound.NotificationStreamSubscribers
import com.diid.stayflow.notification.application.result.NotificationStreamEvent
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import org.springframework.stereotype.Component
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/** Transport bookkeeping only; the application supplies a sink that revalidates access on each send. */
@Component
class NotificationSseConnections :
    NotificationStreamSubscribers,
    NotificationStreamPublisher {
    private class Connection(
        val accommodationId: String?,
        val recipient: NotificationRecipient,
        val sink: NotificationStreamSink,
    ) {
        var active = true // Guarded by this connection's monitor, including the initial send.
    }

    private val connections = ConcurrentHashMap<String, Connection>()

    /** How many streams are open on this instance right now. */
    fun openCount(): Int = connections.size

    override fun register(
        accommodationId: String?,
        recipient: NotificationRecipient,
        sink: NotificationStreamSink,
    ) {
        val id = UUID.randomUUID().toString()
        val connection = Connection(accommodationId, recipient, sink)
        try {
            sink.onClose {
                synchronized(connection) {
                    connection.active = false
                    connections.remove(id, connection)
                }
            }
            synchronized(connection) {
                if (!connection.active) return
                connections[id] = connection
                emit(id, connection)
            }
        } catch (failure: Exception) {
            synchronized(connection) { removeAndClose(id, connection) }
            throw failure
        }
    }

    override fun publish(
        accommodationId: String?,
        recipient: NotificationRecipient,
    ) {
        connections.forEach { (id, connection) ->
            if (connection.accommodationId == accommodationId && connection.recipient == recipient) emit(id, connection)
        }
    }

    override fun refreshAll() {
        connections.forEach { (id, connection) -> emit(id, connection) }
    }

    private fun emit(
        id: String,
        connection: Connection,
    ) = synchronized(connection) {
        if (!connection.active) return@synchronized
        try {
            connection.sink.send(NotificationStreamEvent(connection.recipient.audience.name, connection.recipient.id))
        } catch (_: Exception) {
            removeAndClose(id, connection)
        }
    }

    private fun removeAndClose(
        id: String,
        connection: Connection,
    ) {
        connection.active = false
        connections.remove(id, connection)
        try {
            connection.sink.close()
        } catch (_: Exception) {
            // A broken transport cannot stop other subscribers.
        }
    }
}
