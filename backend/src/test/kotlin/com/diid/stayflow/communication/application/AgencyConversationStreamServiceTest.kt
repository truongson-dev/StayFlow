package com.diid.stayflow.communication.application

import com.diid.stayflow.communication.adapter.outbound.realtime.CommunicationSseConnections
import com.diid.stayflow.communication.application.command.CommunicationActorInput
import com.diid.stayflow.communication.application.port.outbound.AgencyConversationAccess
import com.diid.stayflow.communication.application.port.outbound.AgencyConversationMember
import com.diid.stayflow.communication.application.port.outbound.CommunicationIdentity
import com.diid.stayflow.communication.application.port.outbound.CommunicationStreamSink
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.result.CommunicationStreamEvent
import com.diid.stayflow.communication.application.service.AgencyConversationStreamService
import com.diid.stayflow.communication.application.service.CommunicationBoundary
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class AgencyConversationStreamServiceTest {
    private var allowed = true
    private var tokenValid = true
    private var membership = "member"
    private val registry = CommunicationSseConnections()
    private val work =
        object : CommunicationUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()

            override fun afterRollback(action: () -> Unit) = Unit
        }
    private val access =
        object : AgencyConversationAccess {
            override fun current(
                write: Boolean,
                requireSend: Boolean,
            ): AgencyConversationMember = error("No request identity in a stream")

            override fun requireMentions(
                organizationId: String,
                membershipIds: Set<String>,
            ) = Unit

            override fun readFor(actor: CommunicationActorInput): AgencyConversationMember {
                check(allowed)
                return AgencyConversationMember("org", membership, actor.id, "Member")
            }
        }
    private val identity =
        object : CommunicationIdentity {
            override fun current(): CommunicationActorInput = error("Must authenticate token")

            override fun authenticate(token: String): CommunicationActorInput {
                check(tokenValid)
                return CommunicationActorInput("AGENCY", "account", null)
            }
        }
    private val service = AgencyConversationStreamService(identity, access, work, CommunicationBoundary(), registry)

    private class Sink : CommunicationStreamSink {
        val events = mutableListOf<String>()
        var closed = false
        private var closeAction: (() -> Unit)? = null

        override fun send(event: CommunicationStreamEvent) {
            events.add(event.channelId)
        }

        override fun close() {
            closed = true
            closeAction?.invoke()
        }

        override fun onClose(action: () -> Unit) {
            closeAction = action
            if (closed) action()
        }
    }

    @Test fun `initial and committed events reach only the organization namespace`() {
        val sink = Sink()
        service.execute("token", sink)
        registry.publish("org", "org")
        registry.publish("agency:other", "agency:other")
        assertEquals(listOf("agency:org"), sink.events)
        registry.publish("agency:org", "agency:org")
        assertEquals(2, sink.events.size)
        sink.close()
        registry.publish("agency:org", "agency:org")
        assertEquals(2, sink.events.size)
    }

    @Test fun `revoked permissions close stream before sending another event`() {
        val sink = Sink()
        service.execute("token", sink)
        allowed = false
        registry.refreshAll()
        assertTrue(sink.closed)
        assertEquals(1, sink.events.size)
    }

    @Test fun `expired token and replaced membership cannot keep their subscription`() {
        val expired = Sink()
        service.execute("token", expired)
        tokenValid = false
        registry.refreshAll()
        assertTrue(expired.closed)
        tokenValid = true
        val replaced = Sink()
        service.execute("token", replaced)
        membership = "replacement"
        registry.refreshAll()
        assertTrue(replaced.closed)
        assertEquals(1, replaced.events.size)
    }

    @Test fun `forbidden subscription never emits data`() {
        allowed = false
        val sink = Sink()
        assertThrows(IllegalStateException::class.java) { service.execute("token", sink) }
        assertTrue(sink.closed)
        assertTrue(sink.events.isEmpty())
    }
}
