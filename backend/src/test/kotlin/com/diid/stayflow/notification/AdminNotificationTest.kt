package com.diid.stayflow.notification

import com.diid.stayflow.notification.domain.exception.NotificationFailure
import com.diid.stayflow.notification.domain.model.AdminNotification
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class AdminNotificationTest {
    private fun notice(
        kind: String = AdminNotification.SUBSCRIPTION_REQUEST_FORWARDED,
        ticketId: String? = null,
        requestId: String? = "request",
        accommodationId: String? = null,
    ) = AdminNotification.enqueue(
        "notice",
        "admin",
        "event",
        kind,
        "Title",
        "Body",
        ticketId,
        accommodationId,
        Instant.EPOCH,
        subscriptionRequestId = requestId,
    )

    @Test fun `a forwarded request targets the request without inventing a ticket or hotel`() {
        val row = notice()
        assertEquals("request", row.subscriptionRequestId)
        assertNull(row.ticketId)
        assertNull(row.accommodationId)
    }

    @Test fun `Support notices still target hotel and Agency tickets`() {
        for (hotel in listOf(null, "hotel")) {
            val row = notice(AdminNotification.SUPPORT_TICKET_OPENED, "ticket", null, hotel)
            assertEquals("ticket", row.ticketId)
            assertNull(row.subscriptionRequestId)
        }
    }

    @Test fun `targets must match the kind and cannot be empty or ambiguous`() {
        for ((ticket, request, hotel) in listOf(
            Triple(null, null, null),
            Triple(null, " ", null),
            Triple("ticket", "request", null),
            Triple(null, "request", "hotel"),
        )) {
            assertThrows(NotificationFailure::class.java) { notice(ticketId = ticket, requestId = request, accommodationId = hotel) }
        }
        assertThrows(NotificationFailure::class.java) { notice(AdminNotification.SUPPORT_TICKET_OPENED) }
        assertThrows(NotificationFailure::class.java) { notice(AdminNotification.SUPPORT_TICKET_OPENED, " ", null) }
        assertThrows(NotificationFailure::class.java) { notice(AdminNotification.SUPPORT_TICKET_OPENED, "ticket", "request") }
    }
}
