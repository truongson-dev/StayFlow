package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.command.UpdateDebtCommand
import com.diid.stayflow.finance.application.port.inbound.UpdateDebtUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceAudit
import com.diid.stayflow.finance.application.port.outbound.FinanceAuditEvent
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.domain.exception.missing
import com.diid.stayflow.finance.domain.model.DebtPatch
import com.diid.stayflow.finance.domain.model.FieldChange
import com.diid.stayflow.finance.domain.model.FinancePermission
import com.diid.stayflow.finance.domain.port.outbound.DebtRepository
import com.diid.stayflow.finance.domain.port.outbound.RowLock

class UpdateDebtService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val debts: DebtRepository,
    private val audit: FinanceAudit,
) : UpdateDebtUseCase {
    override fun execute(command: UpdateDebtCommand) =
        financeOperation {
            work.execute {
                val scope = access.require(command.accommodationId, FinancePermission.DEBT_UPDATE, write = true)
                val debt = debts.find(scope.id, command.debtId, RowLock.UPDATE) ?: missing("Debt not found")
                val patch =
                    DebtPatch(
                        command.partyName,
                        command.total,
                        command.dueDate?.let { FieldChange(it.value) },
                        command.note?.let { FieldChange(it.value) },
                        command.contactName?.let { FieldChange(it.value) },
                        command.contactPhone?.let { FieldChange(it.value) },
                        command.contactEmail?.let { FieldChange(it.value) },
                    )
                val updated = debt.update(patch, command.version, scope.now)
                debts.update(updated)
                audit.record(
                    FinanceAuditEvent(
                        scope.id,
                        "finance.debt.updated",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "debt",
                        debt.id,
                        scope.now,
                        before = debt.auditSnapshot(),
                        after = updated.auditSnapshot(),
                        details =
                            mapOf(
                                "partyNameChanged" to (debt.partyName != updated.partyName),
                                "noteChanged" to (debt.note != updated.note),
                                "contactChanged" to (debt.contact != updated.contact),
                            ),
                    ),
                )
                updated.result(scope.today)
            }
        }
}
