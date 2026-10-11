package com.diid.stayflow.billing.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.port.outbound.BillingCashBook
import com.diid.stayflow.billing.application.port.outbound.PaymentCashLine
import com.diid.stayflow.billing.application.port.outbound.RecordedCashLine
import com.diid.stayflow.billing.application.result.BillingOperationException
import com.diid.stayflow.billing.application.result.BillingOperationFailureKind
import com.diid.stayflow.billing.domain.model.CashPurpose
import com.diid.stayflow.finance.application.command.FinanceActorReference
import com.diid.stayflow.finance.application.command.RecordCashEntryCommand
import com.diid.stayflow.finance.application.port.inbound.RecordCashEntryUseCase
import com.diid.stayflow.finance.application.result.FinanceOperationException

/**
 * Every payment and refund owns one cash book line (`refType = PAYMENT`) written in the same transaction.
 * Finance failures keep their own code, e.g. the shift gate's `FINANCE_SHIFT_REQUIRED`.
 */
class FinanceBillingCashBookAdapter(
    private val cashEntries: RecordCashEntryUseCase,
) : BillingCashBook {
    override fun record(line: PaymentCashLine): RecordedCashLine {
        val (direction, group) =
            when (line.purpose) {
                CashPurpose.DEPOSIT -> "IN" to "DEPOSIT"
                CashPurpose.ROOM_PAYMENT -> "IN" to "ROOM_PAYMENT"
                CashPurpose.REFUND -> "OUT" to "REFUND"
            }
        val recorded =
            billingContext {
                try {
                    cashEntries.execute(
                        RecordCashEntryCommand(
                            line.accommodationId,
                            direction,
                            group,
                            line.amount,
                            line.method.name,
                            PAYMENT_REF,
                            line.paymentId,
                            line.note,
                            FinanceActorReference(line.actor.type, line.actor.id),
                        ),
                    )
                } catch (failure: FinanceOperationException) {
                    throw BillingOperationException(
                        failure.code,
                        BillingOperationFailureKind.valueOf(failure.kind.name),
                        failure.message ?: failure.code,
                        failure.params,
                    )
                }
            }
        return RecordedCashLine(recorded.entryId, recorded.shiftId)
    }

    private companion object {
        const val PAYMENT_REF = "PAYMENT"
    }
}
