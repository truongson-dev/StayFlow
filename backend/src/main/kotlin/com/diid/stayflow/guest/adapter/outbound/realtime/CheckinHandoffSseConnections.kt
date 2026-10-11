package com.diid.stayflow.guest.adapter.outbound.realtime

import com.diid.stayflow.guest.application.command.GuestActor
import com.diid.stayflow.guest.application.port.outbound.CheckinHandoffConnections
import com.diid.stayflow.guest.application.port.outbound.CheckinHandoffSink
import com.diid.stayflow.guest.application.result.CheckinHandoffResult
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/** Ephemeral device handoff, like the other servlet SSE registries. Disconnected desks are reported, never queued. */
class CheckinHandoffSseConnections : CheckinHandoffConnections {
    private class Connection(
        val accommodationId: String,
        val actor: GuestActor,
        val sink: CheckinHandoffSink,
    ) {
        var active = true
    }

    private val connections = ConcurrentHashMap<String, Connection>()

    /** How many hand-off streams are open on this instance right now. */
    fun openCount(): Int = connections.size

    override fun register(
        accommodationId: String,
        actor: GuestActor,
        sink: CheckinHandoffSink,
    ) {
        val id = UUID.randomUUID().toString()
        val connection = Connection(accommodationId, actor, sink)
        sink.onClose {
            synchronized(connection) {
                connection.active = false
                connections.remove(id, connection)
            }
        }
        synchronized(connection) {
            if (!connection.active) return
            connections[id] = connection
            if (!emit(id, connection) { it.pulse(true) }) error("Stream is closed")
        }
    }

    override fun publish(
        accommodationId: String,
        actor: GuestActor,
        event: CheckinHandoffResult,
    ): Int =
        connections.entries.count { (id, connection) ->
            connection.accommodationId == accommodationId && connection.actor == actor && emit(id, connection) { it.send(event) }
        }

    override fun pulse() {
        connections.forEach { (id, connection) -> emit(id, connection) { it.pulse(false) } }
    }

    private fun emit(
        id: String,
        connection: Connection,
        send: (CheckinHandoffSink) -> Unit,
    ): Boolean =
        synchronized(connection) {
            if (!connection.active) return@synchronized false
            try {
                send(connection.sink)
                true
            } catch (_: Exception) {
                connection.active = false
                connections.remove(id, connection)
                runCatching { connection.sink.close() }
                false
            }
        }
}
