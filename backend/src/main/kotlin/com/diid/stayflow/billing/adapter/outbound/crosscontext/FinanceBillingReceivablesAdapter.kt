package com.diid.stayflow.billing.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.port.outbound.BillingReceivables
import com.diid.stayflow.billing.application.port.outbound.KnownReceivableParty
import com.diid.stayflow.billing.application.port.outbound.PaymentReceivable
import com.diid.stayflow.billing.application.port.outbound.ReceivablePayoutResult
import com.diid.stayflow.billing.application.port.outbound.ReceivableRefundSource
import com.diid.stayflow.billing.application.port.outbound.SettledReceivablePayout
import com.diid.stayflow.billing.application.result.BillingOperationException
import com.diid.stayflow.billing.application.result.BillingOperationFailureKind
import com.diid.stayflow.billing.domain.model.ReceivableContact
import com.diid.stayflow.finance.application.command.CreditReceivableCommand
import com.diid.stayflow.finance.application.command.FinanceActorReference
import com.diid.stayflow.finance.application.command.OpenReceivableCommand
import com.diid.stayflow.finance.application.command.RefundSettledReceivableCommand
import com.diid.stayflow.finance.application.port.inbound.CreditReceivableUseCase
import com.diid.stayflow.finance.application.port.inbound.OpenReceivableUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadReceivableBalancesUseCase
import com.diid.stayflow.finance.application.port.inbound.RefundSettledReceivableUseCase
import com.diid.stayflow.finance.application.port.inbound.SearchReceivablePartiesUseCase
import com.diid.stayflow.finance.application.query.ReceivableBalancesQuery
import com.diid.stayflow.finance.application.query.SearchReceivablePartiesQuery
import com.diid.stayflow.finance.application.result.FinanceOperationException

/**
 * A folio payment on account owns one finance receivable (`sourceType = FOLIO_PAYMENT`, its payment id), written in
 * the same transaction. Finance failures keep their own code, e.g. `FINANCE_DEBT_CREDIT_EXCEEDS_REMAINING`.
 */
class FinanceBillingReceivablesAdapter(
    private val open: OpenReceivableUseCase,
    private val credit: CreditReceivableUseCase,
    private val balances: ReadReceivableBalancesUseCase,
    private val refund: RefundSettledReceivableUseCase,
    private val parties: SearchReceivablePartiesUseCase,
) : BillingReceivables {
    override fun remaining(
        accommodationId: String,
        paymentIds: Set<String>,
    ): Map<String, Long> =
        finance {
            balances.execute(ReceivableBalancesQuery(accommodationId, SOURCE_TYPE, paymentIds)).mapValues { it.value.remaining }
        }

    override fun balances(
        accommodationId: String,
        paymentIds: Set<String>,
        lock: Boolean,
        debtIds: Map<String, String>,
    ): Map<String, ReceivableRefundSource> =
        finance {
            balances.execute(ReceivableBalancesQuery(accommodationId, SOURCE_TYPE, paymentIds, lock, debtIds)).mapValues { (_, value) ->
                ReceivableRefundSource(value.debtId, value.partyName, value.remaining, value.settled)
            }
        }

    override fun refund(payout: SettledReceivablePayout): ReceivablePayoutResult =
        finance {
            val result =
                refund.execute(
                    RefundSettledReceivableCommand(
                        payout.accommodationId,
                        payout.sourcePaymentId,
                        payout.refundPaymentId,
                        payout.amount,
                        payout.method,
                        payout.reason,
                        FinanceActorReference(payout.actor.type, payout.actor.id),
                    ),
                )
            ReceivablePayoutResult(result.debtId, result.cashEntryId, result.cashShiftId)
        }

    override fun open(receivable: PaymentReceivable): String =
        finance {
            open
                .execute(
                    OpenReceivableCommand(
                        receivable.accommodationId,
                        receivable.bookingId,
                        SOURCE_TYPE,
                        receivable.paymentId,
                        receivable.amount,
                        receivable.debtor,
                        receivable.note,
                        FinanceActorReference(receivable.actor.type, receivable.actor.id),
                        receivable.contact?.name,
                        receivable.contact?.phone,
                        receivable.contact?.email,
                        receivable.contact?.personal == true,
                    ),
                ).debtId
        }

    override fun parties(
        accommodationId: String,
        search: String?,
        size: Int,
    ): List<KnownReceivableParty> =
        finance {
            parties.execute(SearchReceivablePartiesQuery(accommodationId, search, size)).map {
                KnownReceivableParty(it.name, ReceivableContact.of(it.contactName, it.contactPhone, it.contactEmail), it.remaining)
            }
        }

    override fun credit(
        accommodationId: String,
        paymentId: String,
        amount: Long,
    ) {
        finance { credit.execute(CreditReceivableCommand(accommodationId, SOURCE_TYPE, paymentId, amount)) }
    }

    private fun <T> finance(block: () -> T): T =
        billingContext {
            try {
                block()
            } catch (failure: FinanceOperationException) {
                throw BillingOperationException(
                    failure.code,
                    BillingOperationFailureKind.valueOf(failure.kind.name),
                    failure.message ?: failure.code,
                    failure.params,
                )
            }
        }

    private companion object {
        const val SOURCE_TYPE = "FOLIO_PAYMENT"
    }
}
