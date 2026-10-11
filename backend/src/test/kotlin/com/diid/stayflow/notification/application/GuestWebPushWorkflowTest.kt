package com.diid.stayflow.notification.application

import com.diid.stayflow.notification.application.command.GuestWebPushActor
import com.diid.stayflow.notification.application.command.RegisterGuestWebPushCommand
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushBinding
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushDeliveryResult
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSecretsPort
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSettings
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSubscription
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushTargets
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushTransportPort
import com.diid.stayflow.notification.application.port.outbound.NotificationSubscription
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.PushDeliveryCounter
import com.diid.stayflow.notification.application.result.GuestWebPushTargetResult
import com.diid.stayflow.notification.application.service.DispatchGuestWebPushService
import com.diid.stayflow.notification.application.service.GuestWebPushService
import com.diid.stayflow.notification.domain.exception.NotificationFailure
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.notification.domain.model.GuestWebPushDelivery
import com.diid.stayflow.notification.domain.model.GuestWebPushDevice
import com.diid.stayflow.notification.domain.port.outbound.GuestWebPushRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.mockito.Mockito.any
import org.mockito.Mockito.eq
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class GuestWebPushWorkflowTest {
    private val now = Instant.parse("2026-10-14T10:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val actor = GuestWebPushActor("device", "hotel", "stay")
    private val device = GuestWebPushDevice("device", "hotel", "stay", "hash", "encrypted", "vi")
    private val delivery =
        GuestWebPushDelivery(
            "event",
            "device",
            "hotel",
            "stay",
            "channel",
            "message",
            now.minusSeconds(20),
            now.minusSeconds(10),
            now.plusSeconds(280),
        )
    private var planExpired = false
    private val planned =
        NotificationSubscription {
            if (planExpired) {
                throw NotificationFailure(
                    "SUBSCRIPTION_EXPIRED",
                    NotificationFailureKind.FORBIDDEN,
                    "An assigned plan is required",
                )
            }
        }
    private val repo = mock(GuestWebPushRepository::class.java)
    private val secrets = mock(GuestWebPushSecretsPort::class.java)
    private val transport = mock(GuestWebPushTransportPort::class.java)
    private val subscription = GuestWebPushSubscription("https://fcm.googleapis.com/opaque", "key", "auth")
    private val counted = mutableListOf<Boolean>()
    private var active = true
    private var readable = true
    private val work =
        object : NotificationUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()

            override fun afterRollback(action: () -> Unit) = Unit
        }
    private val targets =
        GuestWebPushTargets {
            _,
            _,
            _,
            _,
            _,
            ->
            if (readable) GuestWebPushTargetResult("task", null, "channel", "message") else null
        }

    private fun dispatcher(): DispatchGuestWebPushService {
        `when`(repo.dueIds(now, 20)).thenReturn(listOf("event"))
        `when`(repo.delivery("event")).thenReturn(delivery)
        `when`(repo.delivery("event", true)).thenReturn(delivery)
        `when`(repo.device("device", true)).thenReturn(device)
        `when`(secrets.decrypt("encrypted", GuestWebPushBinding("hotel", "stay", "device"))).thenReturn(subscription)
        return DispatchGuestWebPushService(repo, work, {
            active
        }, targets, secrets, transport, GuestWebPushSettings(true, "public"), clock, countingWebPush())
    }

    private fun countingWebPush() =
        object : PushDeliveryCounter {
            override fun fcm(delivered: Boolean) = error("A guest push is not an FCM push")

            override fun webPush(delivered: Boolean) {
                counted += delivered
            }
        }

    @Test fun `revoked device never sends and removes subscription`() {
        val service = dispatcher()
        active = false
        service.execute()
        verify(repo).removeDevice("device")
        verifyNoInteractions(transport)
    }

    @Test fun `acknowledged or not-yet-due delivery never sends`() {
        val service = dispatcher()
        `when`(repo.delivery("event", true)).thenReturn(delivery.copy(status = "ACKNOWLEDGED"))
        service.execute()
        `when`(repo.delivery("event", true)).thenReturn(delivery.copy(notBefore = now.plusSeconds(1)))
        service.execute()
        verifyNoInteractions(transport)
    }

    @Test fun `message eligibility is rechecked before delivery`() {
        val service = dispatcher()
        readable = false
        service.execute()
        verify(repo).finish("event", "CANCELLED")
        verifyNoInteractions(transport)
    }

    @Test fun `provider receives only generic opaque payload and expiry deletes subscription`() {
        val service = dispatcher()
        val bytes = org.mockito.ArgumentCaptor.forClass(ByteArray::class.java)
        `when`(
            transport.send(eq(subscription) ?: subscription, any(ByteArray::class.java) ?: byteArrayOf()),
        ).thenReturn(GuestWebPushDeliveryResult.EXPIRED)
        service.execute()
        verify(transport).send(eq(subscription) ?: subscription, bytes.capture() ?: byteArrayOf())
        assertEquals("{\"type\":\"GUEST_CHAT_MESSAGE\",\"notificationId\":\"event\"}", bytes.value.toString(Charsets.UTF_8))
        verify(repo).removeDevice("device")
    }

    @Test fun `each web push attempt is counted by its outcome and a send that never happened is not`() {
        val service = dispatcher()
        val send = { transport.send(eq(subscription) ?: subscription, any(ByteArray::class.java) ?: byteArrayOf()) }
        `when`(send()).thenReturn(GuestWebPushDeliveryResult.DELIVERED)
        service.execute()
        `when`(send()).thenReturn(GuestWebPushDeliveryResult.RETRYABLE_FAILURE)
        service.execute()
        `when`(send()).thenReturn(GuestWebPushDeliveryResult.EXPIRED)
        service.execute()
        assertEquals(listOf(true, false, false), counted)
        readable = false
        service.execute()
        assertEquals(3, counted.size)
    }

    @Test fun `transient failure retries bounded then stops`() {
        val service = dispatcher()
        `when`(
            transport.send(eq(subscription) ?: subscription, any(ByteArray::class.java) ?: byteArrayOf()),
        ).thenReturn(GuestWebPushDeliveryResult.RETRYABLE_FAILURE)
        service.execute()
        verify(repo).retry("event", now.plusSeconds(15))
        `when`(repo.delivery("event", true)).thenReturn(delivery.copy(attempts = 3))
        service.execute()
        verify(repo).finish("event", "FAILED")
    }

    @Test fun `click permits readable history after delivery window but cannot cross device`() {
        `when`(repo.delivery("event")).thenReturn(delivery.copy(status = "SENT", expiresAt = now.minusSeconds(100)))
        `when`(repo.device("device")).thenReturn(device)
        var writableRequested: Boolean? = null
        val service =
            GuestWebPushService(
                repo,
                work,
                { true },
                GuestWebPushTargets { _, _, _, _, writable ->
                    writableRequested = writable
                    GuestWebPushTargetResult("task", null, "channel", "message")
                },
                secrets,
                GuestWebPushSettings(true, "public"),
                planned,
                clock,
            )
        assertEquals("message", service.resolve(actor, "event").messageId)
        assertEquals(false, writableRequested)
        assertThrows<NotificationFailure> { service.resolve(actor.copy(sessionId = "other"), "event") }
    }

    @Test fun `acknowledgements limited to current device and maximum hundred IDs`() {
        `when`(repo.device("device", true)).thenReturn(device)
        val service = GuestWebPushService(repo, work, { true }, targets, secrets, GuestWebPushSettings(true, "public"), planned, clock)
        service.acknowledge(actor, listOf("message", "message", "unknown"))
        verify(repo).acknowledge("device", setOf("message", "unknown"), now)
        assertThrows<NotificationFailure> { service.acknowledge(actor, List(101) { "id-$it" }) }
    }

    @Test fun `a hotel without a usable plan refuses guest push use but a guest can still remove the device`() {
        val service = GuestWebPushService(repo, work, { true }, targets, secrets, GuestWebPushSettings(true, "public"), planned, clock)
        planExpired = true
        val refusals =
            listOf(
                { service.config(actor) },
                { service.register(RegisterGuestWebPushCommand(actor, "https://fcm.googleapis.com/opaque", "key", "auth")) },
                { service.acknowledge(actor, listOf("message")) },
                { service.resolve(actor, "event") },
            )
        for (call in refusals) assertEquals("SUBSCRIPTION_EXPIRED", assertThrows<NotificationFailure> { call() }.code)
        verifyNoInteractions(secrets)
        service.remove(actor)
        verify(repo).removeDevice("device")
    }
}
