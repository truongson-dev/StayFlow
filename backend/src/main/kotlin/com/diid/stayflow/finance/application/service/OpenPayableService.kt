package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.command.OpenPayableCommand
import com.diid.stayflow.finance.application.port.inbound.OpenPayableUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.result.OpenedPayableResult
import com.diid.stayflow.finance.domain.exception.conflict
import com.diid.stayflow.finance.domain.model.Debt
import com.diid.stayflow.finance.domain.model.DebtKind
import com.diid.stayflow.finance.domain.model.DebtSource
import com.diid.stayflow.finance.domain.model.FinanceActorRef
import com.diid.stayflow.finance.domain.port.outbound.DebtRepository
import java.util.UUID

class OpenPayableService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val debts: DebtRepository,
    private val codes: DebtCodes,
) : OpenPayableUseCase {
    override fun execute(command: OpenPayableCommand) =
        financeOperation {
            work.execute {
                val actor = command.actor?.let { FinanceActorRef(it.type, it.id) }
                val scope = access.system(command.accommodationId, actor, write = true)
                val source = DebtSource(command.sourceType, command.sourceId)
                if (debts.findActiveBySource(scope.id, source) != null) conflict("The document already has an active payable")
                val debt =
                    Debt.open(
                        UUID.randomUUID().toString(),
                        scope.id,
                        codes.next(scope),
                        DebtKind.AP,
                        command.supplierId,
                        source,
                        command.partyName,
                        command.total,
                        command.dueDate,
                        command.note,
                        actor,
                        scope.now,
                    )
                debts.insert(debt)
                OpenedPayableResult(debt.id, debt.code)
            }
        }
}
