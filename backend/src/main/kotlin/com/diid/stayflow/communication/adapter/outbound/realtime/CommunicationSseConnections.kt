package com.diid.stayflow.communication.adapter.outbound.realtime

import com.diid.stayflow.communication.application.port.outbound.CommunicationStreamPublisher
import com.diid.stayflow.communication.application.port.outbound.CommunicationStreamSink
import com.diid.stayflow.communication.application.port.outbound.CommunicationStreamSubscribers
import com.diid.stayflow.communication.application.result.CommunicationStreamEvent
import org.springframework.stereotype.Component
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/** Transport bookkeeping only; the application supplies a sink that revalidates access on each send. */
@Component
class CommunicationSseConnections :
    CommunicationStreamSubscribers,
    CommunicationStreamPublisher {
    private class Connection(
        val accommodationId: String,
        val channelId: String,
        val sink: CommunicationStreamSink,
    ) {
        var active = true // Guarded by this connection's monitor, including the initial send.
    }

    private val connections = ConcurrentHashMap<String, Connection>()

    override fun register(
        accommodationId: String,
        channelId: String,
        sink: CommunicationStreamSink,
    ) {
        val id = UUID.randomUUID().toString()
        val connection = Connection(accommodationId, channelId, sink)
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
        accommodationId: String,
        channelId: String,
    ) {
        connections.forEach { (id, connection) ->
            if (connection.accommodationId == accommodationId && connection.channelId == channelId) emit(id, connection)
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
            connection.sink.send(CommunicationStreamEvent(connection.channelId))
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
