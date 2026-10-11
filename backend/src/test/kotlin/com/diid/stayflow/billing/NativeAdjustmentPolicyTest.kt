package com.diid.stayflow.billing

import com.diid.stayflow.billing.domain.exception.BillingFailure
import com.diid.stayflow.billing.domain.model.BillingAccount
import com.diid.stayflow.billing.domain.model.BillingAccountStatus
import com.diid.stayflow.billing.domain.model.ChargeType
import com.diid.stayflow.billing.domain.model.Folio
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.service.BillingPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class NativeAdjustmentPolicyTest {
    private val now = Instant.parse("2026-09-25T03:00:00Z")
    private val folio = Folio.open("folio", "hotel", null, now, "reservation")
    private val account = BillingAccount("folio", "RS-001", BillingAccountStatus.CHECKED_IN, bookingId = null)
    private val policy = BillingPolicy()

    private fun room(amount: Long) =
        FolioCharge.post("room", folio, ChargeType.ROOM, "Stay", 1, amount, null, null, null, now, originReservationId = "room-1")

    @Test fun `minimum signed correction cannot bypass the room reduction limit`() {
        val rejected = assertThrows(BillingFailure::class.java) { policy.adjustable(folio, account, listOf(room(500_000)), Long.MIN_VALUE) }
        assertEquals("BILLING_ADJUSTMENT_NOT_ALLOWED", rejected.code)
        assertEquals(500_000L, rejected.params["maxReduction"])
    }

    @Test fun `extreme finite room allowance accepts its exact negative and refuses one unit more`() {
        val charges = listOf(room(Long.MAX_VALUE))
        policy.adjustable(folio, account, charges, -Long.MAX_VALUE)
        val rejected = assertThrows(BillingFailure::class.java) { policy.adjustable(folio, account, charges, Long.MIN_VALUE) }
        assertEquals("BILLING_ADJUSTMENT_NOT_ALLOWED", rejected.code)
    }

    @Test fun `standalone stay correction keeps the same cumulative room allowance as a booked stay`() {
        val prior =
            FolioCharge.adjustment(
                "prior",
                folio,
                -200_000,
                null,
                "Goodwill",
                com.diid.stayflow.billing.domain.model
                    .BillingActorRef("STAFF", "staff"),
                now,
                originReservationId = "room-1",
                moneyKind = com.diid.stayflow.billing.domain.model.MoneyKind.STAY,
            )
        val charges = listOf(room(500_000), prior)
        policy.adjustable(folio, account, charges, -300_000)
        val rejected = assertThrows(BillingFailure::class.java) { policy.adjustable(folio, account, charges, -300_001) }
        assertEquals(300_000L, rejected.params["maxReduction"])
    }
}
