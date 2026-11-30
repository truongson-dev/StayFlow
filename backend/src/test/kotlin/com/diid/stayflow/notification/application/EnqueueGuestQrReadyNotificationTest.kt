package com.diid.stayflow.notification.application

import com.diid.stayflow.notification.application.command.EnqueueGuestQrReadyNotificationCommand
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.service.EnqueueGuestQrReadyNotificationService
import com.diid.stayflow.notification.application.service.NotificationBoundary
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import com.diid.stayflow.notification.domain.port.outbound.PushRepositories
import com.diid.stayflow.notification.domain.port.outbound.PushRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.mockito.ArgumentMatchers.any
import org.mockito.Mockito.doAnswer
import org.mockito.Mockito.mock
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class EnqueueGuestQrReadyNotificationTest {
    private val now = Instant.parse("2026-10-06T07:00:00Z")

    @Test fun `a guest QR hand-over is one sourceless staff notification for the checking-in member only`() {
        val enqueued = mutableListOf<Notification>()
        val audiences = mutableListOf<NotificationAudience>()
        val repository = mock(PushRepository::class.java)
        doAnswer {
            enqueued += it.getArgument<Notification>(0)
            null
        }.`when`(repository).enqueue(any(Notification::class.java) ?: sample())
        val changed = mutableListOf<NotificationRecipient>()
        var wakeups = 0
        val service =
            EnqueueGuestQrReadyNotificationService(
                PushRepositories {
                    audiences += it
                    repository
                },
                object : NotificationUnitOfWork {
                    override fun <T> execute(block: () -> T) = block()

                    override fun afterRollback(action: () -> Unit) = Unit
                },
                { wakeups++ },
                Clock.fixed(now, ZoneOffset.UTC),
                NotificationBoundary(),
                { _, recipient -> changed += recipient },
            )
        val params = mapOf("reservationId" to "stay-1", "bookingId" to "booking-1", "roomCode" to "101", "guestName" to "An")
        service.execute(
            EnqueueGuestQrReadyNotificationCommand("hotel", "guest-qr:stay-1", "desk-1", "Title", "Body", now.plusSeconds(3600), params),
        )
        val row = enqueued.single()
        assertEquals(listOf(NotificationAudience.STAFF), audiences)
        assertEquals("desk-1", row.recipientId)
        assertEquals("GUEST_QR_READY", row.kind)
        assertEquals("guest-qr:stay-1", row.eventId)
        assertNull(row.requestId)
        assertNull(row.channelId)
        assertNull(row.processId)
        assertEquals(params, row.params)
        assertEquals(listOf(NotificationRecipient.staff("desk-1")), changed)
        assertEquals(1, wakeups)
    }

    @Test fun `a guest QR hand-over never names a task and never reaches an owner inbox`() {
        assertThrows<Exception> { sample(requestId = "task") }
        assertThrows<Exception> { sample(audience = NotificationAudience.OWNER) }
    }

    private fun sample(
        requestId: String? = null,
        audience: NotificationAudience = NotificationAudience.STAFF,
    ) = Notification.enqueue(
        "n",
        "hotel",
        requestId,
        "desk-1",
        "guest-qr:stay-1",
        "GUEST_QR_READY",
        "Title",
        "Body",
        now.plusSeconds(60),
        now,
        audience = audience,
    )
}
