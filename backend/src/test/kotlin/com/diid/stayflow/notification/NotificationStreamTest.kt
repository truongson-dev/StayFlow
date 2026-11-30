package com.diid.stayflow.notification

import com.diid.stayflow.notification.adapter.outbound.realtime.NotificationSseConnections
import com.diid.stayflow.notification.application.command.NotificationActorInput
import com.diid.stayflow.notification.application.command.SubscribeNotificationStreamCommand
import com.diid.stayflow.notification.application.port.outbound.NotificationAccessContext
import com.diid.stayflow.notification.application.port.outbound.NotificationAccessFacts
import com.diid.stayflow.notification.application.port.outbound.NotificationIdentity
import com.diid.stayflow.notification.application.port.outbound.NotificationOwnerAccessContext
import com.diid.stayflow.notification.application.port.outbound.NotificationOwnerAccessFacts
import com.diid.stayflow.notification.application.port.outbound.NotificationStreamSink
import com.diid.stayflow.notification.application.port.outbound.NotificationSubscription
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.result.NotificationOperationException
import com.diid.stayflow.notification.application.result.NotificationStreamEvent
import com.diid.stayflow.notification.application.service.NotificationAccess
import com.diid.stayflow.notification.application.service.NotificationBoundary
import com.diid.stayflow.notification.application.service.NotificationStreamService
import com.diid.stayflow.notification.domain.exception.NotificationFailure
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class NotificationStreamTest {
    private val now = Instant.parse("2026-09-11T00:00:00Z")
    private var valid = true
    private var active = true
    private var locked = false
    private val subscription =
        NotificationSubscription {
            if (locked) throw NotificationFailure("SUBSCRIPTION_EXPIRED", NotificationFailureKind.FORBIDDEN, "An assigned plan is required")
        }
    private val registry = NotificationSseConnections()
    private val identity =
        object : NotificationIdentity {
            override fun current() = error("Must reauthenticate the original stream token")

            override fun viaAdminNetwork() = false

            override fun authenticate(
                token: String,
                viaAdminNetwork: Boolean,
            ): NotificationActorInput {
                check(valid) { "Revoked token" }
                return if (token ==
                    "owner"
                ) {
                    NotificationActorInput("OWNER", token, null)
                } else {
                    NotificationActorInput("STAFF", token, "hotel")
                }
            }
        }
    private val service =
        NotificationStreamService(
            identity,
            NotificationAccess(
                NotificationAccessContext {
                    _,
                    _,
                    ->
                    NotificationAccessFacts(active, true, true, null, null, null)
                },
                Clock.fixed(now, ZoneOffset.UTC),
                subscription,
                owners = NotificationOwnerAccessContext { _, _ -> NotificationOwnerAccessFacts(true, true, true) },
            ),
            object : NotificationUnitOfWork {
                override fun <T> execute(block: () -> T) = block()

                override fun afterRollback(action: () -> Unit) = Unit
            },
            NotificationBoundary(),
            registry,
        )

    private class Sink : NotificationStreamSink {
        val events = mutableListOf<NotificationStreamEvent>()
        var closed = false
        private var callback: () -> Unit = {}

        override fun send(event: NotificationStreamEvent) {
            check(!closed)
            events.add(event)
        }

        override fun close() {
            closed = true
            callback()
        }

        override fun onClose(action: () -> Unit) {
            callback = action
            if (closed) action()
        }
    }

    @Test fun `initial resync and updates reach only the recipient and revoked token closes stream`() {
        val first = Sink()
        val second = Sink()
        service.execute(SubscribeNotificationStreamCommand("hotel", "staff"), first)
        service.execute(SubscribeNotificationStreamCommand("hotel", "other"), second)
        assertEquals(1, first.events.size)
        assertEquals(1, second.events.size)
        registry.publish("hotel", NotificationRecipient.staff("staff"))
        registry.publish("foreign", NotificationRecipient.staff("other"))
        assertEquals(2, first.events.size)
        assertEquals(1, second.events.size)
        valid = false
        service.execute()
        assertTrue(first.closed)
        assertTrue(second.closed)
        assertEquals(2, first.events.size)
    }

    @Test fun `heartbeat removes suspended recipients and reconnect begins with resync`() {
        val sink = Sink()
        service.execute(SubscribeNotificationStreamCommand("hotel", "staff"), sink)
        active = false
        service.execute()
        assertTrue(sink.closed)
        active = true
        val reconnected = Sink()
        service.execute(SubscribeNotificationStreamCommand("hotel", "staff"), reconnected)
        assertEquals(1, reconnected.events.size)
        assertEquals(NotificationStreamEvent("STAFF", "staff"), reconnected.events.single())
    }

    @Test fun `heartbeat closes a Staff stream when the plan ends but keeps the Owner stream and refuses reconnecting`() {
        val staff = Sink()
        val owner = Sink()
        service.execute(SubscribeNotificationStreamCommand("hotel", "staff"), staff)
        service.execute(SubscribeNotificationStreamCommand("hotel", "owner"), owner)
        locked = true
        service.execute()
        assertTrue(staff.closed)
        assertFalse(owner.closed)
        val refused =
            assertThrows<NotificationOperationException> { service.execute(SubscribeNotificationStreamCommand("hotel", "staff"), Sink()) }
        assertEquals("SUBSCRIPTION_EXPIRED", refused.code)
        locked = false
        val renewed = Sink()
        service.execute(SubscribeNotificationStreamCommand("hotel", "staff"), renewed)
        assertEquals(1, renewed.events.size)
    }
}
