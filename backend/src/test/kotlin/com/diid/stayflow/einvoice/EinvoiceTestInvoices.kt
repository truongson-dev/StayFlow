package com.diid.stayflow.einvoice

import com.diid.stayflow.einvoice.domain.model.Einvoice
import com.diid.stayflow.einvoice.domain.model.EinvoiceBuyer
import com.diid.stayflow.einvoice.domain.model.EinvoiceIssueMode
import com.diid.stayflow.einvoice.domain.model.EinvoiceProvider
import com.diid.stayflow.einvoice.domain.model.EinvoiceProviderState
import com.diid.stayflow.einvoice.domain.model.EinvoiceSeller
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus
import com.diid.stayflow.einvoice.domain.service.DraftLine
import com.diid.stayflow.einvoice.domain.service.EinvoiceAmounts
import java.time.Instant

/** Invoice fixtures of the unit tests: MISA API mode, serial 1C26TYY, template 1, VAT 8%. */
internal object EinvoiceTestInvoices {
    val NOW: Instant = Instant.parse("2026-09-25T03:00:00Z")

    fun invoice(
        status: EinvoiceStatus = EinvoiceStatus.DRAFT,
        drafts: List<DraftLine> = listOf(DraftLine("Tiền phòng", null, 2, 500_000, "ROOM", "c1")),
        vatPercent: Int = 8,
        buyer: EinvoiceBuyer = EinvoiceBuyer("Nguyen Van A", taxCode = "0101234567", address = "Ha Noi", email = "a@example.test"),
        provider: EinvoiceProviderState = EinvoiceProviderState("ref-1"),
        issueMode: EinvoiceIssueMode = EinvoiceIssueMode.PROVIDER_API,
    ): Einvoice {
        var next = 0
        val lines = EinvoiceAmounts.lines(drafts, vatPercent) { "line-${++next}" }
        val totals = EinvoiceAmounts.totals(lines)
        return Einvoice(
            "inv-1",
            "hotel-a",
            "EIV26-0001",
            "bk-1",
            issueMode,
            if (issueMode == EinvoiceIssueMode.PROVIDER_API) EinvoiceProvider.MISA else null,
            status,
            buyer,
            EinvoiceSeller("Hotel A", "0100000000", "Hanoi", null, null, null, null),
            "1C26TYY",
            "1",
            "TM/CK",
            totals.baseAmount,
            vatPercent,
            totals.vatAmount,
            totals.total,
            null,
            null,
            null,
            null,
            null,
            provider,
            null,
            null,
            null,
            0,
            null,
            NOW,
            NOW,
            lines,
        )
    }
}
