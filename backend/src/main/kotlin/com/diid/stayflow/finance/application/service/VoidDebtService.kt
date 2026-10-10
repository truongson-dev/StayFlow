package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.command.VoidDebtCommand
import com.diid.stayflow.finance.application.port.inbound.VoidDebtUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceAudit
import com.diid.stayflow.finance.application.port.outbound.FinanceAuditEvent
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.domain.exception.missing
import com.diid.stayflow.finance.domain.model.FinancePermission
import com.diid.stayflow.finance.domain.port.outbound.DebtRepository
import com.diid.stayflow.finance.domain.port.outbound.RowLock

class VoidDebtService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val debts: DebtRepository,
    private val audit: FinanceAudit,
) : VoidDebtUseCase {
    override fun execute(command: VoidDebtCommand) =
        financeOperation {
            work.execute {
                val scope = access.require(command.accommodationId, FinancePermission.DEBT_UPDATE, write = true)
                val debt = debts.find(scope.id, command.debtId, RowLock.UPDATE) ?: missing("Debt not found")
                val voided = debt.void(command.version, byOwner = false, now = scope.now)
                debts.update(voided)
                audit.record(
                    FinanceAuditEvent(
                        scope.id,
                        "finance.debt.voided",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "debt",
                        debt.id,
                        scope.now,
                        before = debt.auditSnapshot(),
                        after = voided.auditSnapshot(),
                    ),
                )
                voided.result(scope.today)
            }
        }
}
