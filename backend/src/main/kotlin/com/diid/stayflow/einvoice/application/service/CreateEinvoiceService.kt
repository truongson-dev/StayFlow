package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.command.CreateEinvoiceCommand
import com.diid.stayflow.einvoice.application.port.inbound.CreateEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork

class CreateEinvoiceService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val drafts: EinvoiceDrafts,
    private val ledger: EinvoiceLedger,
) : CreateEinvoiceUseCase {
    override fun execute(command: CreateEinvoiceCommand) =
        einvoiceOperation {
            work.execute {
                val scope = access.require(command.accommodationId, EinvoicePermission.INVOICE_CREATE, write = true)
                ledger.result(drafts.create(scope, command))
            }
        }
}
