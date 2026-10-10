package com.diid.stayflow.einvoice

import com.diid.stayflow.einvoice.EinvoiceTestInvoices.invoice
import com.diid.stayflow.einvoice.domain.exception.EinvoiceFailure
import com.diid.stayflow.einvoice.domain.model.EinvoiceProviderState
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus
import com.diid.stayflow.einvoice.domain.service.DraftLine
import com.diid.stayflow.einvoice.domain.service.EinvoiceAmounts
import com.diid.stayflow.einvoice.domain.service.EinvoiceRules
import com.diid.stayflow.einvoice.domain.service.FolioCharge
import com.diid.stayflow.einvoice.domain.service.LineVat
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class ReservationInvoiceDomainTest {
    @Test fun `bookingless financial invoice follows its real folio while manual invoice remains independent`() {
        val stay = invoice().copy(bookingId = null, folioId = "folio")
        assertTrue(EinvoiceRules.followsFolio(stay))
        assertFalse(EinvoiceRules.followsFolio(stay.copy(folioId = null)))
    }

    @Test fun `every submitted state freezes source money but drafts and definitive failures do not`() {
        val protected = setOf(EinvoiceStatus.ISSUING, EinvoiceStatus.AWAITING_SIGNATURE, EinvoiceStatus.PROCESSING, EinvoiceStatus.ISSUED)
        EinvoiceStatus.entries.forEach { status ->
            assertEquals(status in protected, EinvoiceRules.protectsFinancialScope(invoice().copy(status = status)), status.name)
        }
    }

    @Test fun `ambiguous or externally recorded failed issue remains protected until reconciliation`() {
        val failed = invoice().copy(status = EinvoiceStatus.FAILED)
        assertTrue(EinvoiceRules.protectsFinancialScope(failed.copy(providerState = EinvoiceProviderState("ref", outcomeUnknown = true))))
        assertTrue(
            EinvoiceRules.protectsFinancialScope(failed.copy(providerState = EinvoiceProviderState("ref", transactionId = "transaction"))),
        )
        assertFalse(EinvoiceRules.protectsFinancialScope(failed.copy(providerState = EinvoiceProviderState("ref"))))
    }

    @Test fun `allocated VAT residue is kept exactly rather than rerounded on a partial source`() {
        val source = FolioCharge("source", "ROOM", "Room", 4, LineVat(8, 1))
        val lines = EinvoiceAmounts.lines(EinvoiceAmounts.fromFolio(listOf(source)), 8) { "line" }
        assertEquals(4, lines.single().amount)
        assertEquals(1, lines.single().vatAmount)
        assertEquals(5, lines.single().total)
    }

    @Test fun `captured tax change invalidates a prepared invoice even when rate and net amount stay equal`() {
        val current = EinvoiceAmounts.lines(listOf(DraftLine("Room", null, 1, 4, folioVat = LineVat(8, 0))), 8) { "line" }
        val changed = current.map { it.copy(vatAmount = 1, total = 5) }
        assertFalse(EinvoiceRules.sameLines(current, changed))
    }

    @Test fun `zero net captured tax residue is retained alongside positive room charges`() {
        val drafts =
            EinvoiceAmounts.fromFolio(
                listOf(
                    FolioCharge("room", "ROOM", "Room", 10, LineVat(8, 0)),
                    FolioCharge("rounding", "ROOM", "Captured tax remainder", 0, LineVat(8, 1)),
                ),
            )
        val lines = EinvoiceAmounts.lines(drafts, 8) { "line" }
        assertEquals(2, lines.size)
        assertEquals(11, EinvoiceAmounts.totals(lines).total)
    }

    @Test fun `negative minimum amount fails as a financial error without recursion or overflow`() {
        assertThrows(EinvoiceFailure::class.java) { EinvoiceAmounts.vat(Long.MIN_VALUE, 8) }
    }

    @Test fun `invoice header addition rejects overflow rather than wrapping credit`() {
        val lines =
            EinvoiceAmounts.lines(
                listOf(
                    DraftLine("A", null, 1, Long.MAX_VALUE, folioVat = LineVat(null, 0)),
                    DraftLine("B", null, 1, 1, folioVat = LineVat(null, 0)),
                ),
                0,
            ) { "line" }
        assertThrows(EinvoiceFailure::class.java) { EinvoiceAmounts.totals(lines) }
    }

    @Test fun `invoice coverage deduplicates nightly runs by the original source id`() {
        val source = invoice()
        val lines = source.lines + source.lines.map { it.copy(id = "copy-${it.id}", lineNo = it.lineNo + 1) }
        assertEquals(setOf("c1"), EinvoiceRules.coveredChargeIds(source.copy(lines = lines)))
    }

    @Test fun `older manual invoice references do not fabricate source coverage`() {
        val source = invoice()
        assertEquals(null, EinvoiceRules.coveredChargeIds(source.copy(lines = source.lines.map { it.copy(refType = null, refId = null) })))
        assertEquals(null, EinvoiceRules.coveredChargeIds(source.copy(lines = emptyList())))
    }

    @Test fun `captured tax cannot overflow an individual invoice line`() {
        assertThrows(EinvoiceFailure::class.java) {
            EinvoiceAmounts.lines(listOf(DraftLine("A", null, 1, Long.MAX_VALUE, folioVat = LineVat(8, 1))), 8) { "line" }
        }
    }
}
