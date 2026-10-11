package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.command.CreditReceivableCommand
import com.diid.stayflow.finance.application.port.inbound.CreditReceivableUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.result.CreditedReceivableResult
import com.diid.stayflow.finance.domain.exception.missing
import com.diid.stayflow.finance.domain.model.DebtSource
import com.diid.stayflow.finance.domain.port.outbound.DebtRepository
import com.diid.stayflow.finance.domain.port.outbound.RowLock

class CreditReceivableService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val debts: DebtRepository,
) : CreditReceivableUseCase {
    override fun execute(command: CreditReceivableCommand) =
        financeOperation {
            work.execute {
                val scope = access.system(command.accommodationId, null, write = true)
                val source = DebtSource(command.sourceType, command.sourceId)
                val debt = debts.findActiveBySource(scope.id, source, RowLock.UPDATE) ?: missing("Receivable not found")
                val credited = debt.credit(command.amount, scope.now)
                debts.update(credited)
                CreditedReceivableResult(credited.id, credited.remaining)
            }
        }
}
