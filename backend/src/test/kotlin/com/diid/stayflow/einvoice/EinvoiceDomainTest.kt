package com.diid.stayflow.einvoice

import com.diid.stayflow.einvoice.EinvoiceTestInvoices.invoice
import com.diid.stayflow.einvoice.domain.exception.EinvoiceFailure
import com.diid.stayflow.einvoice.domain.model.EinvoiceIssueMode
import com.diid.stayflow.einvoice.domain.model.EinvoiceProviderState
import com.diid.stayflow.einvoice.domain.model.EinvoiceSeller
import com.diid.stayflow.einvoice.domain.model.EinvoiceSettings
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus.AWAITING_SIGNATURE
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus.CANCELLED
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus.DRAFT
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus.EXPORTED
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus.FAILED
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus.ISSUED
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus.ISSUING
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus.PROCESSING
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus.REVIEWED
import com.diid.stayflow.einvoice.domain.model.ProviderMode
import com.diid.stayflow.einvoice.domain.service.DraftLine
import com.diid.stayflow.einvoice.domain.service.EinvoiceAmounts
import com.diid.stayflow.einvoice.domain.service.EinvoiceInput
import com.diid.stayflow.einvoice.domain.service.EinvoiceRules
import com.diid.stayflow.einvoice.domain.service.FolioCharge
import com.diid.stayflow.einvoice.domain.service.LineVat
import com.diid.stayflow.einvoice.domain.service.RoomNight
import com.diid.stayflow.einvoice.domain.service.RoomStay
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate

class EinvoiceDomainTest {
    @Test fun `state machine follows contract 07 and CANCELLED is terminal`() {
        val expected =
            mapOf(
                DRAFT to setOf(EXPORTED, ISSUED, CANCELLED, REVIEWED),
                EXPORTED to setOf(ISSUED, CANCELLED, REVIEWED),
                REVIEWED to setOf(ISSUING, FAILED, CANCELLED),
                ISSUING to setOf(AWAITING_SIGNATURE, PROCESSING, ISSUED, FAILED),
                AWAITING_SIGNATURE to setOf(PROCESSING, ISSUED, FAILED, CANCELLED),
                PROCESSING to setOf(ISSUED, FAILED),
                FAILED to setOf(REVIEWED, ISSUING, CANCELLED),
                ISSUED to setOf(CANCELLED),
                CANCELLED to emptySet(),
            )
        for (from in EinvoiceStatus.entries) {
            for (to in EinvoiceStatus.entries) {
                assertEquals(to in expected.getValue(from), from.canMoveTo(to), "$from -> $to")
            }
        }
        val failure = assertThrows(EinvoiceFailure::class.java) { ISSUED.requireMoveTo(DRAFT) }
        assertEquals("EINVOICE_INVALID_TRANSITION", failure.code)
        assertEquals(mapOf("status" to "ISSUED", "target" to "DRAFT"), failure.params)
        assertNull(EinvoiceStatus.parse("issued"))
        assertEquals(PROCESSING, EinvoiceStatus.parse("PROCESSING"))
    }

    @Test fun `VAT rounds half up per line and negative lines carry negative VAT`() {
        assertEquals(80_000, EinvoiceAmounts.vat(1_000_000, 8))
        assertEquals(1, EinvoiceAmounts.vat(13, 8)) // 1.04
        assertEquals(1, EinvoiceAmounts.vat(7, 8)) // 0.56
        assertEquals(0, EinvoiceAmounts.vat(6, 8)) // 0.48
        assertEquals(-8_000, EinvoiceAmounts.vat(-100_000, 8))
        assertEquals(0, EinvoiceAmounts.vat(500_000, 0))

        val lines =
            EinvoiceAmounts.lines(
                listOf(DraftLine("Room", null, 2, 500_000), DraftLine("Voucher", "", 1, -100_000, "DISCOUNT", "d1")),
                8,
            ) { "id" }
        assertEquals(listOf(1, 2), lines.map { it.lineNo })
        assertEquals(listOf("Lần", "Lần"), lines.map { it.unit })
        assertEquals(listOf(1_000_000L, -100_000L), lines.map { it.amount })
        assertEquals(listOf(80_000L, -8_000L), lines.map { it.vatAmount })
        assertEquals(listOf(1_080_000L, -108_000L), lines.map { it.total })
        val totals = EinvoiceAmounts.totals(lines)
        assertEquals(900_000, totals.baseAmount)
        assertEquals(72_000, totals.vatAmount)
        assertEquals(972_000, totals.total)
    }

    @Test fun `totals reject a non-positive base and an overflowing line`() {
        val zero = EinvoiceAmounts.lines(listOf(DraftLine("Room", null, 1, 100), DraftLine("Voucher", null, 1, -100)), 8) { "id" }
        assertEquals("EINVOICE_INVALID_AMOUNT", assertThrows(EinvoiceFailure::class.java) { EinvoiceAmounts.totals(zero) }.code)
        val overflow =
            assertThrows(EinvoiceFailure::class.java) {
                EinvoiceAmounts.lines(listOf(DraftLine("Room", null, 100_000, Long.MAX_VALUE / 10)), 8) { "id" }
            }
        assertEquals("EINVOICE_INVALID_AMOUNT", overflow.code)
    }

    @Test fun `a hand-made draft takes no VAT while tax vat is disabled`() {
        fun settings(enabled: Boolean) =
            EinvoiceSettings(
                EinvoiceIssueMode.MANUAL_DRAFT,
                null,
                ProviderMode.SANDBOX,
                EinvoiceSeller(null, null, null, null, null, null, null),
                null,
                null,
                enabled,
                8,
            )
        assertEquals(8, EinvoiceRules.draftVatPercent(null, settings(true)))
        assertEquals(10, EinvoiceRules.draftVatPercent(10, settings(true)))
        assertEquals(0, EinvoiceRules.draftVatPercent(null, settings(false)))
        assertEquals(0, EinvoiceRules.draftVatPercent(0, settings(false)))
        val refused = assertThrows(EinvoiceFailure::class.java) { EinvoiceRules.draftVatPercent(8, settings(false)) }
        assertEquals("EINVOICE_INVALID_INPUT", refused.code)
        assertEquals("vatPercent", refused.params["field"])
    }

    @Test fun `folio charges become one line each and skip zero amounts`() {
        val drafts =
            EinvoiceAmounts.fromFolio(
                listOf(
                    FolioCharge("c1", "ROOM", "Room 101", 500_000, LineVat(8, 40_000)),
                    FolioCharge("c2", "SERVICE", " ", 50_000, LineVat(null, 0)),
                    FolioCharge("c3", "SURCHARGE", "Late", 0, LineVat(8, 0)),
                    FolioCharge("c4", "DISCOUNT", "", -20_000, LineVat(8, -1_600)),
                ),
            )
        assertEquals(listOf("Room 101", "Dịch vụ khách sạn", "Giảm giá"), drafts.map { it.description })
        assertEquals(listOf("ROOM", "SERVICE", "DISCOUNT"), drafts.map { it.refType })
        assertEquals(listOf("c1", "c2", "c4"), drafts.map { it.refId })
        assertEquals(DraftLine("Dịch vụ lưu trú", "Lần", 1, 300_000), EinvoiceAmounts.stayLine(300_000))
    }

    @Test fun `folio lines keep the VAT the folio charged, KCT included, so the invoice totals the folio`() {
        val folio =
            listOf(
                FolioCharge("c1", "ROOM", "Room 101", 500_005, LineVat(8, 40_000)),
                FolioCharge("c2", "SERVICE", "Spa", 60_000, LineVat(null, 0)),
                FolioCharge("c3", "DISCOUNT", "Voucher", -50_007, LineVat(8, -4_001)),
            )
        var id = 0
        val lines = EinvoiceAmounts.lines(EinvoiceAmounts.fromFolio(folio), 10) { "l-${++id}" }
        assertEquals(listOf(8, null, 8), lines.map { it.vatPercent })
        assertEquals(listOf(40_000L, 0L, -4_001L), lines.map { it.vatAmount })
        val totals = EinvoiceAmounts.totals(lines)
        assertEquals(folio.sumOf { it.amount + it.vat.amount }, totals.total)
        assertEquals(35_999, totals.vatAmount)
    }

    @Test fun `a room charge of nights at one rate reads as nights at the nightly rate`() {
        val room = FolioCharge("c1", "ROOM", "Deluxe", 1_500_000, LineVat(8, 120_000), "BOOKING_ROOM", "br-1")
        val stay = RoomStay("br-1", nights(LocalDate.of(2026, 10, 3), 500_000, 500_000, 500_000))
        val drafts = EinvoiceAmounts.fromFolio(listOf(room), listOf(stay))
        assertEquals(
            listOf(DraftLine("Deluxe · 101 · 03/10–06/10", "Đêm", 3, 500_000, "ROOM", "c1", LineVat(8, 120_000))),
            drafts,
        )
        val lines = EinvoiceAmounts.lines(drafts, 10) { "l" }
        assertEquals(1_500_000, lines.single().amount)
        assertEquals(1_620_000, EinvoiceAmounts.totals(lines).total)
    }

    @Test fun `room nights at several rates or rooms become one line per run and keep the folio VAT`() {
        val start = LocalDate.of(2026, 12, 30)
        val stay =
            RoomStay(
                "br-1",
                nights(start, 500_001, 500_001, 700_003) +
                    RoomNight(start.plusDays(3), 700_003, "Suite", "201") +
                    RoomNight(start.plusDays(4), 700_003, "Suite", "201"),
            )
        val total = stay.nights.sumOf { it.amount }
        val room = FolioCharge("c1", "ROOM", "Deluxe", total, LineVat(8, 248_001), "BOOKING_ROOM", "br-1")
        val surcharge = FolioCharge("c2", "SURCHARGE", "Phụ thu trả phòng muộn", 100_000, LineVat(8, 8_000))
        val drafts = EinvoiceAmounts.fromFolio(listOf(room, surcharge), listOf(stay))
        assertEquals(
            listOf(
                "Deluxe · 101 · 30/12–01/01",
                "Deluxe · 101 · 01/01–02/01",
                "Suite · 201 · 02/01–04/01",
                "Phụ thu trả phòng muộn",
            ),
            drafts.map { it.description },
        )
        assertEquals(listOf("Đêm", "Đêm", "Đêm", "Lần"), drafts.map { it.unit })
        assertEquals(listOf(2, 1, 2, 1), drafts.map { it.quantity })
        assertEquals(listOf(500_001L, 700_003L, 700_003L, 100_000L), drafts.map { it.unitPrice })
        assertEquals(listOf("c1", "c1", "c1", "c2"), drafts.map { it.refId })
        val lines = EinvoiceAmounts.lines(drafts, 10) { "l" }
        assertEquals(listOf(80_000L, 56_000L, 112_001L, 8_000L), lines.map { it.vatAmount })
        assertEquals(total + 100_000, EinvoiceAmounts.totals(lines).baseAmount)
        assertEquals(256_001, EinvoiceAmounts.totals(lines).vatAmount)
        val kct = EinvoiceAmounts.fromFolio(listOf(room.copy(vat = LineVat(null, 0))), listOf(stay))
        assertTrue(kct.all { it.folioVat == LineVat(null, 0) })
    }

    @Test fun `a room charge the nights do not explain keeps one line`() {
        val room = FolioCharge("c1", "ROOM", "Deluxe", 1_000_000, LineVat(8, 80_000), "BOOKING_ROOM", "br-1")
        val fallback = listOf(DraftLine("Deluxe", "Lần", 1, 1_000_000, "ROOM", "c1", LineVat(8, 80_000)))
        val start = LocalDate.of(2026, 10, 3)
        for (stays in listOf(
            emptyList(),
            listOf(RoomStay("br-1", emptyList())),
            listOf(RoomStay("br-1", nights(start, 500_000, 400_000))),
            listOf(RoomStay("br-1", nights(start, 1_000_000, 0))),
            listOf(RoomStay("br-2", nights(start, 500_000, 500_000))),
        )) {
            assertEquals(fallback, EinvoiceAmounts.fromFolio(listOf(room), stays), stays.toString())
        }
        val unlinked = room.copy(refType = null, refId = null)
        assertEquals(fallback, EinvoiceAmounts.fromFolio(listOf(unlinked), listOf(RoomStay("br-1", nights(start, 500_000, 500_000)))))
    }

    @Test fun `a booking invoice follows its folio until MISA holds it or it is recorded issued`() {
        for (status in listOf(DRAFT, EXPORTED, REVIEWED, FAILED)) assertTrue(EinvoiceRules.followsFolio(invoice(status)), status.name)
        for (status in listOf(ISSUING, AWAITING_SIGNATURE, PROCESSING, ISSUED, CANCELLED)) {
            assertFalse(EinvoiceRules.followsFolio(invoice(status)), status.name)
        }
        assertFalse(EinvoiceRules.followsFolio(invoice(FAILED, provider = EinvoiceProviderState("ref-1", transactionId = "tx-1"))))
        assertFalse(EinvoiceRules.followsFolio(invoice(FAILED, provider = EinvoiceProviderState("ref-1", outcomeUnknown = true))))
        assertFalse(EinvoiceRules.followsFolio(invoice(DRAFT).copy(bookingId = null)))
    }

    @Test fun `issuing compares the content of the lines, not their ids`() {
        val current = invoice(DRAFT)
        val same = EinvoiceAmounts.lines(listOf(DraftLine("Tiền phòng", null, 2, 500_000, "ROOM", "c1")), 8) { "other" }
        assertTrue(EinvoiceRules.sameLines(current.lines, same))
        EinvoiceRules.requireFolioLines(current, same)
        val minibar = same + EinvoiceAmounts.lines(listOf(DraftLine("Minibar", null, 1, 150_000, "SERVICE", "c2")), 8) { "x" }
        val changed =
            listOf(
                minibar,
                EinvoiceAmounts.lines(listOf(DraftLine("Tiền phòng", null, 2, 400_000, "ROOM", "c1")), 8) { "x" },
                EinvoiceAmounts.lines(listOf(DraftLine("Tiền phòng", null, 2, 500_000, "ROOM", "c1")), 10) { "x" },
                EinvoiceAmounts.lines(listOf(DraftLine("Phòng", null, 2, 500_000, "ROOM", "c1")), 8) { "x" },
            )
        for (folio in changed) assertFalse(EinvoiceRules.sameLines(current.lines, folio))
        val failure = assertThrows(EinvoiceFailure::class.java) { EinvoiceRules.requireFolioLines(current, minibar) }
        assertEquals("EINVOICE_FOLIO_CHANGED", failure.code)
        assertEquals(1_080_000L, failure.params["total"])
        assertEquals(1_242_000L, failure.params["folioTotal"])
    }

    @Test fun `edit and delete are limited to untouched invoices`() {
        EinvoiceRules.requireEditable(invoice(DRAFT))
        EinvoiceRules.requireEditable(invoice(FAILED))
        assertEquals(
            "EINVOICE_INVALID_TRANSITION",
            assertThrows(EinvoiceFailure::class.java) {
                EinvoiceRules.requireEditable(invoice(REVIEWED))
            }.code,
        )
        val unknown = invoice(FAILED, provider = EinvoiceProviderState("ref-1", outcomeUnknown = true))
        assertEquals("EINVOICE_OUTCOME_UNKNOWN", assertThrows(EinvoiceFailure::class.java) { EinvoiceRules.requireEditable(unknown) }.code)

        assertTrue(EinvoiceRules.deletable(invoice(DRAFT), attempted = false))
        assertFalse(EinvoiceRules.deletable(invoice(DRAFT), attempted = true))
        assertFalse(EinvoiceRules.deletable(invoice(DRAFT).copy(exportedAt = Instant.EPOCH), attempted = false))
        assertFalse(EinvoiceRules.deletable(invoice(EXPORTED), attempted = false))
        assertTrue(EinvoiceRules.deletable(invoice(CANCELLED).copy(cancelReason = "Duplicate"), attempted = false))
        assertFalse(EinvoiceRules.deletable(invoice(DRAFT, provider = EinvoiceProviderState("ref-1", previewUrl = "u")), false))
    }

    @Test fun `cancel needs a reason and leaves MISA to the operator`() {
        assertEquals("Duplicate", EinvoiceRules.requireCancellable(invoice(DRAFT), " Duplicate "))
        val noReason = assertThrows(EinvoiceFailure::class.java) { EinvoiceRules.requireCancellable(invoice(DRAFT), " ") }
        assertEquals("reason", noReason.params["field"])
        // The operator deleted the unsigned draft, or cancelled the invoice, in MISA first.
        val sent = EinvoiceProviderState("ref-1", transactionId = "tx")
        assertEquals("x", EinvoiceRules.requireCancellable(invoice(AWAITING_SIGNATURE), "x"))
        assertEquals("x", EinvoiceRules.requireCancellable(invoice(ISSUED, provider = sent), "x"))
        assertEquals("x", EinvoiceRules.requireCancellable(invoice(ISSUED, issueMode = EinvoiceIssueMode.MANUAL_DRAFT), "x"))
        // E6, and a FAILED invoice MISA may still hold.
        assertEquals("x", EinvoiceRules.requireCancellable(invoice(FAILED), "x"))
        assertEquals("x", EinvoiceRules.requireCancellable(invoice(FAILED, provider = sent), "x"))
        val unknown = EinvoiceProviderState("ref-1", outcomeUnknown = true)
        assertEquals("x", EinvoiceRules.requireCancellable(invoice(FAILED, provider = unknown), "x"))
        // Still being sent or processed: the reconcile job settles it.
        for (status in listOf(ISSUING, PROCESSING, CANCELLED)) {
            assertEquals(
                "EINVOICE_INVALID_TRANSITION",
                assertThrows(EinvoiceFailure::class.java) { EinvoiceRules.requireCancellable(invoice(status, provider = sent), "x") }.code,
                "$status",
            )
        }
    }

    @Test fun `the number MISA gave is recorded by hand on a draft, an unsigned MISA draft or a FAILED one MISA may hold`() {
        for (status in listOf(DRAFT, EXPORTED, AWAITING_SIGNATURE)) EinvoiceRules.requireManualIssue(invoice(status))
        EinvoiceRules.requireManualIssue(invoice(FAILED, provider = EinvoiceProviderState("ref-1", outcomeUnknown = true)))
        EinvoiceRules.requireManualIssue(invoice(FAILED, provider = EinvoiceProviderState("ref-1", transactionId = "tx")))
        for (invoice in listOf(invoice(FAILED), invoice(ISSUED), invoice(CANCELLED))) {
            assertEquals(
                "EINVOICE_INVALID_TRANSITION",
                assertThrows(EinvoiceFailure::class.java) { EinvoiceRules.requireManualIssue(invoice) }.code,
                "${invoice.status}",
            )
        }
    }

    @Test fun `issue needs a fresh preview and blocks while the outcome is unknown`() {
        assertTrue(EinvoiceRules.requireIssuable(invoice(REVIEWED)))
        assertFalse(EinvoiceRules.requireIssuable(invoice(AWAITING_SIGNATURE)))
        assertEquals(
            "EINVOICE_INVALID_TRANSITION",
            assertThrows(EinvoiceFailure::class.java) {
                EinvoiceRules.requireIssuable(invoice(DRAFT))
            }.code,
        )
        assertEquals(
            "EINVOICE_INVALID_TRANSITION",
            assertThrows(EinvoiceFailure::class.java) {
                EinvoiceRules.requireIssuable(invoice(FAILED))
            }.code,
        )
        val unknown = invoice(FAILED, provider = EinvoiceProviderState("ref-1", outcomeUnknown = true))
        assertEquals("EINVOICE_OUTCOME_UNKNOWN", assertThrows(EinvoiceFailure::class.java) { EinvoiceRules.requireIssuable(unknown) }.code)
        assertEquals(
            "EINVOICE_OUTCOME_UNKNOWN",
            assertThrows(EinvoiceFailure::class.java) { EinvoiceRules.requirePreviewable(unknown) }.code,
        )
        val manual = invoice(REVIEWED, issueMode = EinvoiceIssueMode.MANUAL_DRAFT)
        assertEquals(
            "EINVOICE_PROVIDER_NOT_CONFIGURED",
            assertThrows(EinvoiceFailure::class.java) { EinvoiceRules.requireIssuable(manual) }.code,
        )
        // An unknown outcome reconciles as if the submission were still in flight.
        assertEquals(ISSUING, EinvoiceRules.reconcileBase(unknown))
        EinvoiceRules.requireReconcileMove(unknown, AWAITING_SIGNATURE)
        assertThrows(EinvoiceFailure::class.java) { EinvoiceRules.requireReconcileMove(invoice(FAILED), ISSUED) }
        val sent = invoice(FAILED).let { it.copy(providerState = it.providerState.copy(transactionId = "tx-1")) }
        assertEquals(ISSUING, EinvoiceRules.reconcileBase(sent))
        EinvoiceRules.requireReconcileMove(sent, ISSUED)
        EinvoiceRules.requireReconcileMove(sent, PROCESSING)
        EinvoiceRules.requireReconcileMove(sent, FAILED)
    }

    @Test fun `provider payload checks line and header totals`() {
        EinvoiceRules.requireProviderPayload(invoice())
        val broken = invoice().let { it.copy(total = it.total + 1) }
        val failure = assertThrows(EinvoiceFailure::class.java) { EinvoiceRules.requireProviderPayload(broken) }
        assertEquals("MISA_TOTAL_MISMATCH", failure.params["providerCode"])
        val noTemplate = assertThrows(EinvoiceFailure::class.java) { EinvoiceRules.requireProviderPayload(invoice().copy(template = null)) }
        assertEquals("EINVOICE_PROVIDER_NOT_CONFIGURED", noTemplate.code)
    }

    @Test fun `input checks name the rejected field`() {
        assertEquals("x", EinvoiceInput.optional("note", " x ", 5))
        assertNull(EinvoiceInput.optional("note", "  ", 5))
        assertEquals("note", assertThrows(EinvoiceFailure::class.java) { EinvoiceInput.optional("note", "123456", 5) }.params["field"])
        assertThrows(EinvoiceFailure::class.java) { EinvoiceInput.email("buyerEmail", "not-an-email") }
        assertEquals("0101234567", EinvoiceInput.taxCode("buyerTaxCode", " 0101234567 "))
        assertEquals("0101234567-001", EinvoiceInput.taxCode("buyerTaxCode", "0101234567-001"))
        assertNull(EinvoiceInput.taxCode("buyerTaxCode", " "))
        for (bad in listOf("010123456", "01012345678", "0101234567001", "0101234567-01", "01012345AB", "0101234567 001")) {
            val failure = assertThrows(EinvoiceFailure::class.java) { EinvoiceInput.taxCode("buyerTaxCode", bad) }
            assertEquals("EINVOICE_INVALID_TAX_CODE", failure.code, bad)
            assertEquals("buyerTaxCode", failure.params["field"], bad)
        }
        assertThrows(EinvoiceFailure::class.java) { EinvoiceInput.url("lookupUrl", "ftp://example.test", 100) }
        assertEquals("https://x.test/a", EinvoiceInput.url("lookupUrl", "https://x.test/a", 100))
        assertThrows(EinvoiceFailure::class.java) { EinvoiceInput.percent("vatPercent", 101) }
        assertThrows(EinvoiceFailure::class.java) { EinvoiceInput.baseAmount(-1) }
        assertThrows(EinvoiceFailure::class.java) { EinvoiceInput.notFuture("issuedAt", Instant.MAX, Instant.EPOCH) }
        val quantity = assertThrows(EinvoiceFailure::class.java) { EinvoiceInput.line(2, "Room", null, 0, 10, null, null) }
        assertEquals("lines[2].quantity", quantity.params["field"])
        val price = assertThrows(EinvoiceFailure::class.java) { EinvoiceInput.line(0, "Room", null, 1, 1_000_000_001, null, null) }
        assertEquals("lines[0].unitPrice", price.params["field"])
        assertEquals(1, EinvoiceInput.line(0, " Room ", null, null, 10, null, null).quantity)
        EinvoiceInput.lineCount(0)
        assertThrows(EinvoiceFailure::class.java) { EinvoiceInput.lineCount(81) }
    }

    private fun nights(
        from: LocalDate,
        vararg amounts: Long,
    ) = amounts.mapIndexed { index, amount -> RoomNight(from.plusDays(index.toLong()), amount, "Deluxe", "101") }
}
