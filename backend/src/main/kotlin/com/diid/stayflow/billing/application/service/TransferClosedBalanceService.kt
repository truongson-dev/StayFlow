package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.TransferClosedBalanceCommand
import com.diid.stayflow.billing.application.port.inbound.TransferClosedBalanceUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingAudit
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.domain.model.BillingActorRef
import com.diid.stayflow.billing.domain.model.PaymentIdempotency
import com.diid.stayflow.billing.domain.model.PaymentIdempotencySource
import com.diid.stayflow.billing.domain.model.PaymentRequest
import com.diid.stayflow.billing.domain.model.ReceivableContact

/**
 * What a cancelled or no-show booking still owes moves to a receivable of its booker, by the same DIRECT_BILL payment the
 * desk's transfer takes. The step belongs to the closure, so it asks for no permission; a job has no person to record, so
 * its payment is authored by [BillingActorRef.CLOSURE]. Reinstating a no-show takes back what its debt still owes
 * ([PaymentDesk.returnClosedBalance]).
 */
class TransferClosedBalanceService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val desk: PaymentDesk,
    private val audit: BillingAudit,
) : TransferClosedBalanceUseCase {
    override fun execute(command: TransferClosedBalanceCommand) {
        billingOperation {
            work.execute {
                val actor = command.actor?.let { BillingActorRef(it.type, it.id) } ?: BillingActorRef.CLOSURE
                val scope = access.system(command.accommodationId, write = true, actor = actor)
                val contact = ReceivableContact.guest(command.phone, command.email)
                val request = PaymentRequest.transfer(command.amount, command.partyName, null, contact)
                val key = PaymentIdempotency.closureKey(command.bookingId, scope.now)
                val result = desk.take(scope, command.bookingId, key, request, PaymentIdempotencySource.INTERNAL)
                audit.folioTransferred(scope, command.bookingId, request, result)
            }
        }
    }
}
