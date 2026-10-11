package com.diid.stayflow.notification.application

import com.diid.stayflow.notification.application.command.EnqueueOwnerTicketNotificationCommand
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.service.EnqueueOwnerTicketNotificationService
import com.diid.stayflow.notification.application.service.NotificationBoundary
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.model.NotificationPushStatus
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

class EnqueueOwnerTicketNotificationTest {
    private val now = Instant.parse("2026-10-29T07:00:00Z")

    @Test fun `a ticket notice is one bell-only Owner row that names the ticket and wakes no push`() {
        val enqueued = mutableListOf<Notification>()
        val audiences = mutableListOf<NotificationAudience>()
        val repository = mock(PushRepository::class.java)
        doAnswer {
            enqueued += it.getArgument<Notification>(0)
            null
        }.`when`(repository).enqueue(any(Notification::class.java) ?: sample())
        val changed = mutableListOf<NotificationRecipient>()
        val service =
            EnqueueOwnerTicketNotificationService(
                PushRepositories {
                    audiences += it
                    repository
                },
                object : NotificationUnitOfWork {
                    override fun <T> execute(block: () -> T) = block()

                    override fun afterRollback(action: () -> Unit) = Unit
                },
                Clock.fixed(now, ZoneOffset.UTC),
                NotificationBoundary(),
                { _, recipient -> changed += recipient },
            )
        val params = mapOf("ticketCode" to "TK26-0007", "category" to "BUG")
        service.execute(
            EnqueueOwnerTicketNotificationCommand(
                "hotel",
                "owner-1",
                "ticket-1",
                "m-1:SUPPORT_TICKET_REPLIED",
                KIND,
                "Title",
                "Body",
                params,
            ),
        )
        val row = enqueued.single()
        assertEquals(listOf(NotificationAudience.OWNER), audiences)
        assertEquals("owner-1", row.recipientId)
        assertEquals("hotel", row.accommodationId)
        assertEquals(KIND, row.kind)
        assertEquals("ticket-1", row.ticketId)
        assertEquals("m-1:SUPPORT_TICKET_REPLIED", row.eventId)
        assertEquals(NotificationPushStatus.NOT_REQUESTED, row.pushStatus)
        assertNull(row.requestId)
        assertNull(row.processId)
        assertEquals(params, row.params)
        assertEquals(listOf(NotificationRecipient(NotificationAudience.OWNER, "owner-1")), changed)
    }

    @Test fun `a ticket notice always names its ticket and only an Owner may hold one`() {
        assertThrows<Exception> { sample(ticketId = null) }
        assertThrows<Exception> { sample(ticketId = " ") }
        assertThrows<Exception> { sample(audience = NotificationAudience.STAFF) }
        assertThrows<Exception> { sample(processId = "process") }
        assertThrows<Exception> { sample(kind = "PROCESS_BOTTLENECK", processId = "process") }
    }

    @Test fun `no other kind may name a ticket and the process notice keeps its own source`() {
        assertThrows<Exception> { sample(kind = "TASK_AVAILABLE", requestId = "task", ticketId = "ticket-1") }
        sample(kind = "PROCESS_BOTTLENECK", ticketId = null, processId = "process")
    }

    private fun sample(
        kind: String = KIND,
        requestId: String? = null,
        audience: NotificationAudience = NotificationAudience.OWNER,
        processId: String? = null,
        ticketId: String? = "ticket-1",
    ) = Notification.enqueue(
        "n",
        "hotel",
        requestId,
        "owner-1",
        "event",
        kind,
        "Title",
        "Body",
        now.plusSeconds(60),
        now,
        processId = processId,
        audience = audience,
        ticketId = ticketId,
    )

    private companion object {
        const val KIND = "SUPPORT_TICKET_REPLIED"
    }
}
