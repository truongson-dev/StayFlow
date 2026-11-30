package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.command.EinvoiceCommand
import com.diid.stayflow.einvoice.application.port.inbound.ReconcileEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.domain.service.EinvoiceRules

/** Operator reconcile; the only way to settle AWAITING_SIGNATURE and outcome-unknown invoices. */
class ReconcileEinvoiceService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val ledger: EinvoiceLedger,
    private val desk: MisaDesk,
    private val reconciler: MisaReconciler,
) : ReconcileEinvoiceUseCase {
    override fun execute(command: EinvoiceCommand) =
        einvoiceOperation {
            val (scope, serial) =
                work.execute {
                    val scope = access.require(command.accommodationId, EinvoicePermission.INVOICE_ISSUE, write = true)
                    val invoice = ledger.require(scope.id, command.id)
                    EinvoiceRules.requireMisa(invoice)
                    scope to invoice.serial
                }
            val reconciled = desk.serialized(scope.id, serial) { reconciler.reconcile(scope.accommodation, command.id, scope.caller) }
            work.execute { ledger.result(reconciled) }
        }
}
