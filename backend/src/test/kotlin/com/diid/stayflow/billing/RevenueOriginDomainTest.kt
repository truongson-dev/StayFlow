package com.diid.stayflow.billing

import com.diid.stayflow.billing.domain.exception.BillingFailure
import com.diid.stayflow.billing.domain.model.ChargeType
import com.diid.stayflow.billing.domain.model.Folio
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.ServiceRevenueEntry
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class RevenueOriginDomainTest {
    private val now = Instant.parse("2026-10-21T08:00:00Z")
    private val folio = Folio.open("folio", "hotel", null, now, "stay")

    private fun charge() =
        FolioCharge.post(
            "charge",
            folio,
            ChargeType.SERVICE,
            "Minibar",
            1,
            100,
            10,
            null,
            null,
            now,
            originReservationId = "stay",
        )

    @Test fun `service repricing retains consumption origin independently from settlement routing`() {
        val original = charge()
        val revised = original.reprice(50, null, now.plusSeconds(60))
        val movement = requireNotNull(ServiceRevenueEntry.change("change", original, revised, revised.updatedAt))
        assertEquals("stay", revised.originReservationId)
        assertEquals("stay", movement.originReservationId)
        assertEquals(-50L, movement.amount)
        assertEquals(-5L, movement.vatAmount)
    }

    @Test fun `initial service journal captures immutable reservation origin`() {
        val movement = requireNotNull(ServiceRevenueEntry.change("entry", null, charge(), now))
        assertEquals("stay", movement.originReservationId)
        assertEquals(100L, movement.amount)
        assertEquals(10L, movement.vatAmount)
    }

    @Test fun `service origin cannot be reassigned during a later price correction`() {
        val original = charge()
        assertThrows(BillingFailure::class.java) {
            ServiceRevenueEntry.change("invalid", original, original.reprice(50, null, now).copy(originReservationId = "other"), now)
        }
    }

    @Test fun `empty reservation origin is rejected before persistence`() {
        assertThrows(BillingFailure::class.java) { charge().copy(originReservationId = " ") }
    }
}
