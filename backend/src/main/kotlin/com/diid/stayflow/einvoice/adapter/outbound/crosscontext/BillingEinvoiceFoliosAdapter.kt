package com.diid.stayflow.einvoice.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.port.inbound.ReadFolioLinesUseCase
import com.diid.stayflow.billing.application.query.FolioQuery
import com.diid.stayflow.billing.application.result.BillingOperationException
import com.diid.stayflow.billing.application.result.BillingOperationFailureKind
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFolio
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFolioMissing
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFolios
import com.diid.stayflow.einvoice.domain.service.FolioCharge
import com.diid.stayflow.einvoice.domain.service.LineVat

private const val PAYMENT = "PAYMENT"
private const val DIRECT_BILL = "DIRECT_BILL"

class BillingEinvoiceFoliosAdapter(
    private val folios: ReadFolioLinesUseCase,
) : EinvoiceFolios {
    override fun read(
        accommodationId: String,
        bookingId: String,
    ): EinvoiceFolio {
        val folio =
            try {
                folios.execute(FolioQuery(accommodationId, bookingId))
            } catch (failure: BillingOperationException) {
                if (failure.kind == BillingOperationFailureKind.NOT_FOUND) throw EinvoiceFolioMissing()
                einvoiceContext { throw failure }
            }
        return EinvoiceFolio(
            folio.total,
            folio.charges.map {
                FolioCharge(it.id, it.type, it.description, it.amount, LineVat(it.vatPercent, it.vatAmount), it.refType, it.refId)
            },
            folio.payments
                .filter { it.kind == PAYMENT && it.method == DIRECT_BILL }
                .mapNotNull { it.debtId }
                .toSet(),
        )
    }
}
