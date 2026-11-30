package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.port.inbound.ReadEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.query.EinvoiceQuery

class ReadEinvoiceService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val ledger: EinvoiceLedger,
) : ReadEinvoiceUseCase {
    override fun execute(query: EinvoiceQuery) =
        einvoiceOperation {
            work.execute {
                val scope = access.require(query.accommodationId, EinvoicePermission.INVOICE_READ)
                ledger.result(ledger.require(scope.id, query.id))
            }
        }
}
