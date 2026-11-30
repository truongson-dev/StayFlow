package com.diid.stayflow.subscription

import com.diid.stayflow.subscription.domain.exception.SubscriptionFailure
import com.diid.stayflow.subscription.domain.model.SubscriptionOperation
import com.diid.stayflow.subscription.domain.model.SubscriptionRequest
import com.diid.stayflow.subscription.domain.model.SubscriptionRequestStatus
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class SubscriptionRequestTest {
    private val now = Instant.parse("2026-10-29T03:00:00Z")
    private val pending =
        SubscriptionRequest(
            "request",
            "owner",
            "agency",
            setOf("hotel"),
            null,
            null,
            SubscriptionOperation.RENEW,
            "PRO",
            emptySet(),
            3,
            1137000,
            SubscriptionRequestStatus.PENDING_AGENCY,
            "r1",
            "owner",
            now,
            now,
        )

    @Test fun `a request goes from the Agency to the Admin, who records the agreed amount`() {
        val forwarded = pending.forward("agency-member", "  Đã thu tiền mặt  ", now, "r2")
        assertEquals(SubscriptionRequestStatus.FORWARDED_TO_ADMIN, forwarded.status)
        assertEquals("Đã thu tiền mặt", forwarded.forwardNote)
        assertTrue(forwarded.status.open)
        val activated = forwarded.activate("admin", 1000000, now, "r3")
        assertEquals(SubscriptionRequestStatus.ACTIVATED, activated.status)
        assertEquals(1000000, activated.agreedAmount)
        assertFalse(activated.status.open)
        assertEquals(null, pending.forward("agency-member", " ", now, "r2").forwardNote)
    }

    @Test fun `only the right party moves each state and a rejection needs a reason`() {
        val state = { block: () -> Unit ->
            assertEquals("SUBSCRIPTION_REQUEST_STATE", assertThrows(SubscriptionFailure::class.java, block).code)
        }
        state { pending.activate("admin", 1, now, "r2") }
        state { pending.reject(true, "admin", "No payment", now, "r2") }
        val forwarded = pending.forward("agency-member", null, now, "r2")
        // Forwarding means the Agency took the payment, so the Owner can no longer withdraw.
        state { forwarded.cancel("owner", now, "r3") }
        state { forwarded.reject(false, "agency-member", "Late", now, "r3") }
        state { forwarded.forward("agency-member", null, now, "r3") }
        assertEquals("No payment", forwarded.reject(true, "admin", " No payment ", now, "r3").rejectReason)
        assertEquals(SubscriptionRequestStatus.CANCELLED, pending.cancel("owner", now, "r2").status)
        assertEquals(SubscriptionRequestStatus.REJECTED, pending.reject(false, "agency-member", "Wrong plan", now, "r2").status)
        assertThrows(SubscriptionFailure::class.java) { pending.reject(false, "agency-member", "  ", now, "r2") }
        assertThrows(SubscriptionFailure::class.java) { forwarded.activate("admin", -1, now, "r3") }
        state { pending.cancel("owner", now, "r2").cancel("owner", now, "r3") }
    }

    @Test fun `a change names the subscription it replaces and still buys months`() {
        assertThrows(SubscriptionFailure::class.java) { pending.copy(operation = SubscriptionOperation.CHANGE) }
        val change =
            pending.copy(
                operation = SubscriptionOperation.CHANGE,
                subscriptionId = "sub",
                subscriptionRevision = "rev",
            )
        assertEquals(SubscriptionOperation.CHANGE, change.operation)
        assertEquals(3, change.months)
        assertThrows(SubscriptionFailure::class.java) { pending.copy(months = 2) }
    }
}
