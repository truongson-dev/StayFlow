package com.diid.stayflow.billing

import com.diid.stayflow.billing.domain.exception.BillingFailure
import com.diid.stayflow.billing.domain.model.ChargeRef
import com.diid.stayflow.billing.domain.model.ChargeType
import com.diid.stayflow.billing.domain.model.Folio
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.InvoiceSourceLock
import com.diid.stayflow.billing.domain.service.FolioFinancialScopes
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class FolioFinancialScopesTest {
    private val policy = FolioFinancialScopes()
    private val now = Instant.parse("2026-10-21T00:00:00Z")
    private val folio = Folio.open("folio", "hotel", null, now, "a")
    private val unmapped = listOf(InvoiceSourceLock(null))

    @Test fun `line repricing is refused even if the folio total stays equal`() {
        val a = charge("a", 100)
        val b = charge("b", 100)
        locked { policy.requireUnchanged(unmapped, listOf(a, b), listOf(charge("a", 90), charge("b", 110))) }
    }

    @Test fun `source ordering and operational timestamps do not falsely rewrite issued finance`() {
        val a = charge("a", 100)
        val b = charge("b", 50)
        policy.requireUnchanged(unmapped, listOf(a, b), listOf(b.copy(updatedAt = now.plusSeconds(5)), a))
    }

    @Test fun `an issued invoice protects descriptions and VAT treatment`() {
        val line = charge("a", 100)
        locked { policy.requireUnchanged(unmapped, listOf(line), listOf(line.copy(description = "Changed"))) }
        locked { policy.requireUnchanged(unmapped, listOf(line), listOf(charge("a", 100, percent = null))) }
    }

    @Test fun `known invoice coverage allows later consumption on the same folio`() {
        val billed = charge("billed", 100)
        val later = charge("later", 20, ChargeType.SERVICE)
        policy.requireUnchanged(listOf(InvoiceSourceLock(setOf(billed.id))), listOf(billed), listOf(billed, later))
    }

    @Test fun `a later unbilled line can change while a billed line stays immutable`() {
        val billed = charge("billed", 100)
        val later = charge("later", 20, ChargeType.SERVICE)
        val locks = listOf(InvoiceSourceLock(setOf(billed.id)))
        policy.requireUnchanged(locks, listOf(billed, later), listOf(billed, charge("later", 30, ChargeType.SERVICE)))
        locked { policy.requireUnchanged(locks, listOf(billed, later), listOf(charge("billed", 90), later)) }
    }

    @Test fun `a billed line cannot leave the folio`() {
        val service = charge("service", 100, ChargeType.SERVICE)
        locked { policy.requireUnchanged(listOf(InvoiceSourceLock(setOf(service.id))), listOf(service), emptyList()) }
    }

    @Test fun `an unmapped historic invoice permits new consumption without inventing coverage`() {
        val existing = charge("old", 100)
        val later = charge("new", 20, ChargeType.SERVICE)
        policy.requireUnchanged(unmapped, listOf(existing), listOf(existing, later))
        locked { policy.requireUnchanged(unmapped, listOf(existing), listOf(charge("old", 90), later)) }
    }

    private fun charge(
        id: String,
        amount: Long,
        type: ChargeType = ChargeType.ROOM,
        percent: Int? = 8,
    ) = FolioCharge.post(id, folio, type, id, 1, amount, percent, ChargeRef("RESERVATION", id), null, now, originReservationId = "room-1")

    private fun locked(block: () -> Unit) {
        assertEquals("BILLING_INVOICE_SCOPE_LOCKED", assertThrows(BillingFailure::class.java, block).code)
    }
}
