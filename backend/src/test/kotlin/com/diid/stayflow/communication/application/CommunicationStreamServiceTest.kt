package com.diid.stayflow.communication.application

import com.diid.stayflow.communication.adapter.outbound.realtime.CommunicationSseConnections
import com.diid.stayflow.communication.application.command.CommunicationActorInput
import com.diid.stayflow.communication.application.command.SubscribeCommunicationStreamCommand
import com.diid.stayflow.communication.application.port.outbound.CommunicationAuthorization
import com.diid.stayflow.communication.application.port.outbound.CommunicationIdentity
import com.diid.stayflow.communication.application.port.outbound.CommunicationStreamSink
import com.diid.stayflow.communication.application.port.outbound.CommunicationTaskContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.result.CommunicationOperationException
import com.diid.stayflow.communication.application.result.CommunicationOperationFailureKind
import com.diid.stayflow.communication.application.result.CommunicationStreamEvent
import com.diid.stayflow.communication.application.service.ChannelAccessService
import com.diid.stayflow.communication.application.service.CommunicationBoundary
import com.diid.stayflow.communication.application.service.CommunicationStreamService
import com.diid.stayflow.communication.application.service.ScopedChannelReader
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.`when`
import java.time.Instant

class CommunicationStreamServiceTest {
    private val events = mutableListOf<String>()
    private var tokenValid = true
    private var permitted = true
    private var planEnded = false
    private val registry = CommunicationSseConnections()
    private val command = SubscribeCommunicationStreamCommand("hotel", "channel", "token")
    private val identity =
        object : CommunicationIdentity {
            override fun current(): CommunicationActorInput = error("Streams must reauthenticate their token")

            override fun authenticate(token: String): CommunicationActorInput {
                assertEquals("token", token)
                events.add("authenticate")
                if (!tokenValid) {
                    throw CommunicationOperationException(
                        "COMMUNICATION_UNAUTHENTICATED",
                        CommunicationOperationFailureKind.UNAUTHENTICATED,
                        "Revoked",
                    )
                }
                return CommunicationActorInput("STAFF", "staff", "hotel")
            }
        }
    private val authorization =
        object : CommunicationAuthorization {
            override fun validate(
                actor: CommunicationActor,
                accommodationId: String,
            ) {
                events.add("scope")
                if (planEnded) {
                    throw CommunicationOperationException(
                        "SUBSCRIPTION_EXPIRED",
                        CommunicationOperationFailureKind.FORBIDDEN,
                        "An assigned plan is required",
                    )
                }
            }

            override fun requireCapability(
                actor: CommunicationActor,
                accommodationId: String,
                capability: String,
                lock: Boolean,
            ) {
                events.add("authorize")
                assertEquals("communication.channel.read", capability)
                if (!permitted) {
                    throw CommunicationOperationException(
                        "COMMUNICATION_FORBIDDEN",
                        CommunicationOperationFailureKind.FORBIDDEN,
                        "Revoked",
                    )
                }
            }
        }
    private val work =
        object : CommunicationUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()

            override fun afterRollback(action: () -> Unit) = Unit
        }
    private val channels =
        mock(ChannelRepository::class.java).also {
            `when`(it.findScoped("hotel", "channel", false)).thenReturn(
                Channel.createInternal("channel", "hotel", "Internal", null, 0, null, Instant.parse("2026-09-07T00:00:00Z")),
            )
        }
    private val service =
        CommunicationStreamService(
            identity,
            ScopedChannelReader(channels),
            ChannelAccessService(authorization, CommunicationTaskContext { _, _ -> null }),
            work,
            CommunicationBoundary(),
            registry,
        )

    private inner class Sink : CommunicationStreamSink {
        var sent = 0
        var closed = false
        var beforeRegister: () -> Unit = {}
        private var closeAction: (() -> Unit)? = null

        override fun send(event: CommunicationStreamEvent) {
            assertEquals("channel", event.channelId)
            events.add("send")
            sent++
        }

        override fun close() {
            closed = true
            closeAction?.invoke()
        }

        override fun onClose(action: () -> Unit) {
            beforeRegister()
            closeAction = action
            if (closed) action()
        }
    }

    @Test fun `authorization precedes opening and every initial committed and heartbeat send`() {
        val sink = Sink()
        service.execute(command, sink)
        assertEquals(listOf("authenticate", "scope", "authorize", "authenticate", "scope", "authorize", "send"), events)
        events.clear()
        registry.publish("hotel", "channel")
        service.execute()
        assertEquals(List(2) { listOf("authenticate", "scope", "authorize", "send") }.flatten(), events)
        assertEquals(3, sink.sent)
    }

    @Test fun `invalid initial token fails before any channel read or registration`() {
        val sink = Sink()
        tokenValid = false
        assertThrows(CommunicationOperationException::class.java) { service.execute(command, sink) }
        verifyNoInteractions(channels)
        registry.refreshAll()
        assertEquals(listOf("authenticate"), events)
        assertTrue(sink.closed)
        assertEquals(0, sink.sent)
    }

    @Test fun `revocation between preflight and initial send closes without sending`() {
        val sink = Sink().also { it.beforeRegister = { tokenValid = false } }
        service.execute(command, sink)
        assertTrue(sink.closed)
        assertEquals(0, sink.sent)
        events.clear()
        registry.publish("hotel", "channel")
        service.execute()
        assertTrue(events.isEmpty())
    }

    @Test fun `token invalidation on publication prevents send and subsequent heartbeats`() {
        val sink = Sink()
        service.execute(command, sink)
        events.clear()
        tokenValid = false
        registry.publish("hotel", "channel")
        service.execute()
        assertEquals(listOf("authenticate"), events)
        assertEquals(1, sink.sent)
        assertTrue(sink.closed)
    }

    @Test fun `permission invalidation on heartbeat prevents send and subsequent publication`() {
        val sink = Sink()
        service.execute(command, sink)
        events.clear()
        permitted = false
        service.execute()
        registry.publish("hotel", "channel")
        assertEquals(listOf("authenticate", "scope", "authorize"), events)
        assertEquals(1, sink.sent)
        assertTrue(sink.closed)
    }

    @Test fun `an open stream of a hotel whose plan ended is closed at the next heartbeat`() {
        val sink = Sink()
        service.execute(command, sink)
        events.clear()
        planEnded = true
        service.execute()
        registry.publish("hotel", "channel")
        assertEquals(listOf("authenticate", "scope"), events)
        assertEquals(1, sink.sent)
        assertTrue(sink.closed)
    }
}
