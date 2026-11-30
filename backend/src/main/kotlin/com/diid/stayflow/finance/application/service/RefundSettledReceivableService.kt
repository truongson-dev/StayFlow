package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.command.RefundSettledReceivableCommand
import com.diid.stayflow.finance.application.port.inbound.RefundSettledReceivableUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.port.outbound.ReceivableRefundLedger
import com.diid.stayflow.finance.application.port.outbound.ReceivableRefundRecord
import com.diid.stayflow.finance.application.result.RefundedReceivableResult
import com.diid.stayflow.finance.domain.exception.invalidField
import com.diid.stayflow.finance.domain.exception.missing
import com.diid.stayflow.finance.domain.model.CashDirection
import com.diid.stayflow.finance.domain.model.CashEntry
import com.diid.stayflow.finance.domain.model.CashEntryRef
import com.diid.stayflow.finance.domain.model.CashGroup
import com.diid.stayflow.finance.domain.model.CashRefType
import com.diid.stayflow.finance.domain.model.DebtSource
import com.diid.stayflow.finance.domain.model.FinanceActorRef
import com.diid.stayflow.finance.domain.model.PaymentMethod
import com.diid.stayflow.finance.domain.port.outbound.DebtRepository
import com.diid.stayflow.finance.domain.port.outbound.RowLock
import java.util.UUID

class RefundSettledReceivableService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val debts: DebtRepository,
    private val book: CashBook,
    private val refunds: ReceivableRefundLedger,
) : RefundSettledReceivableUseCase {
    override fun execute(command: RefundSettledReceivableCommand) =
        financeOperation {
            work.execute {
                val actor = FinanceActorRef(command.actor.type, command.actor.id)
                val scope = access.system(command.accommodationId, actor, write = true)
                val method = PaymentMethod.parse(command.method)
                if (method !in
                    setOf(PaymentMethod.CASH, PaymentMethod.BANK_TRANSFER)
                ) {
                    invalidField("method", "Choose cash or bank transfer")
                }
                val debt =
                    debts.findActiveBySource(scope.id, DebtSource("FOLIO_PAYMENT", command.sourceId), RowLock.UPDATE)
                        ?: missing("Receivable not found")
                val updated = debt.refundSettled(command.amount, scope.now)
                val entry =
                    CashEntry.record(
                        UUID.randomUUID().toString(),
                        scope.id,
                        null,
                        scope.today,
                        CashDirection.OUT,
                        CashGroup.REFUND,
                        command.amount,
                        method,
                        CashEntryRef(CashRefType.PAYMENT, command.billingPaymentId),
                        command.reason,
                        null,
                        actor,
                        scope.now,
                    )
                val posted = book.record(scope, entry)
                refunds.insert(
                    ReceivableRefundRecord(
                        UUID.randomUUID().toString(),
                        scope.id,
                        debt.id,
                        command.billingPaymentId,
                        command.amount,
                        method.name,
                        posted.id,
                        scope.now,
                    ),
                )
                debts.update(updated)
                RefundedReceivableResult(debt.id, posted.id, posted.shiftId)
            }
        }
}
