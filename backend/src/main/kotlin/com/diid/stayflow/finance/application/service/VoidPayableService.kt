package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.command.VoidPayableCommand
import com.diid.stayflow.finance.application.port.inbound.VoidPayableUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.result.VoidedPayableResult
import com.diid.stayflow.finance.domain.model.DebtSource
import com.diid.stayflow.finance.domain.port.outbound.DebtRepository
import com.diid.stayflow.finance.domain.port.outbound.RowLock

class VoidPayableService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val debts: DebtRepository,
) : VoidPayableUseCase {
    override fun execute(command: VoidPayableCommand) =
        financeOperation {
            work.execute {
                val scope = access.system(command.accommodationId, null, write = true)
                val debt = debts.findActiveBySource(scope.id, DebtSource(command.sourceType, command.sourceId), RowLock.UPDATE)
                debt?.void(null, byOwner = true, now = scope.now)?.also(debts::update)
                VoidedPayableResult(debt?.id)
            }
        }
}
