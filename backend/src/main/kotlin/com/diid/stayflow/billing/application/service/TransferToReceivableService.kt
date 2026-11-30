package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.TransferToReceivableCommand
import com.diid.stayflow.billing.application.port.inbound.TransferToReceivableUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingAudit
import com.diid.stayflow.billing.application.port.outbound.BillingAuditEvent
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.result.PaymentRecordResult
import com.diid.stayflow.billing.domain.model.PaymentRequest
import com.diid.stayflow.billing.domain.model.ReceivableContact

/**
 * "Chuyển công nợ" (OPERA Direct Bill / City Ledger, Cloudbeds "transfer to Accounts Receivable"): a DIRECT_BILL
 * payment settles the folio's whole remaining balance and finance opens a receivable of the named debtor for it.
 * Nothing reaches the cash book until finance settles that debt; the folio then closes like any settled folio.
 */
class TransferToReceivableService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val desk: PaymentDesk,
    private val audit: BillingAudit,
) : TransferToReceivableUseCase {
    override fun execute(command: TransferToReceivableCommand) =
        billingOperation {
            work.execute {
                val scope = access.require(command.accommodationId, BillingPermission.FOLIO_TRANSFER_RECEIVABLE, write = true)
                val contact = ReceivableContact.of(command.contactName, command.contactPhone, command.contactEmail)
                val request = PaymentRequest.transfer(command.amount, command.partyName, command.note, contact)
                val result = desk.take(scope, command.bookingId, command.idempotencyKey, request)
                audit.folioTransferred(scope, command.bookingId, request, result)
                result
            }
        }
}

/** The audit row of a balance transfer, once per payment: a replay wrote it already. */
internal fun BillingAudit.folioTransferred(
    scope: BillingScope,
    bookingId: String,
    request: PaymentRequest,
    result: PaymentRecordResult,
) {
    if (result.idempotent) return
    record(
        BillingAuditEvent(
            scope.id,
            "billing.folio.transferred",
            scope.actor?.type ?: "SYSTEM",
            scope.actor?.id,
            "payment",
            result.payment.id,
            scope.now,
            before = emptyMap(),
            after = mapOf("amount" to request.amount, "method" to request.method.name),
            links = mapOf("booking" to bookingId),
            deduplicationKey = "billing.folio.transferred:${result.payment.id}",
        ),
    )
}
