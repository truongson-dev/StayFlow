package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.command.CreateDebtCommand
import com.diid.stayflow.finance.application.port.inbound.CreateDebtUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceAudit
import com.diid.stayflow.finance.application.port.outbound.FinanceAuditEvent
import com.diid.stayflow.finance.application.port.outbound.FinanceDebtCreationRequests
import com.diid.stayflow.finance.application.port.outbound.FinanceDebtCreationRequestsRecord
import com.diid.stayflow.finance.application.port.outbound.FinanceLocks
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.domain.exception.missing
import com.diid.stayflow.finance.domain.model.CashIdempotency
import com.diid.stayflow.finance.domain.model.Debt
import com.diid.stayflow.finance.domain.model.DebtContact
import com.diid.stayflow.finance.domain.model.DebtKind
import com.diid.stayflow.finance.domain.model.FinancePermission
import com.diid.stayflow.finance.domain.model.parseEnum
import com.diid.stayflow.finance.domain.port.outbound.DebtRepository
import java.util.UUID

class CreateDebtService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val debts: DebtRepository,
    private val codes: DebtCodes,
    private val requests: FinanceDebtCreationRequests,
    private val locks: FinanceLocks,
    private val audit: FinanceAudit,
) : CreateDebtUseCase {
    override fun execute(command: CreateDebtCommand) =
        financeOperation {
            work.execute {
                val scope = access.require(command.accommodationId, FinancePermission.DEBT_CREATE, write = true)
                val idempotency =
                    command.idempotencyKey?.let {
                        CashIdempotency(
                            it,
                            fingerprint(
                                command.kind,
                                command.partyName?.trim(),
                                command.supplierId?.trim()?.ifEmpty { null },
                                command.total,
                                command.dueDate,
                                command.note?.trim()?.ifEmpty { null },
                                command.contactName?.trim()?.ifEmpty { null },
                                command.contactPhone?.trim()?.ifEmpty { null },
                                command.contactEmail?.trim()?.ifEmpty { null },
                            ),
                        )
                    }
                if (idempotency != null) {
                    locks.acquire(scope.id, "finance:debt-create:${idempotency.key}")
                    requests.find(scope.id, idempotency.key)?.let { stored ->
                        stored.idempotency.requireSameRequest(idempotency)
                        return@execute (debts.find(scope.id, stored.debtId) ?: missing("Debt not found")).result(scope.today)
                    }
                }
                val kind = parseEnum(DebtKind.entries, command.kind, "kind")
                val supplierId = command.supplierId?.trim()?.takeIf { it.isNotEmpty() }
                val debt =
                    Debt.open(
                        UUID.randomUUID().toString(),
                        scope.id,
                        codes.next(scope),
                        kind,
                        supplierId,
                        null,
                        command.partyName,
                        command.total,
                        command.dueDate,
                        command.note,
                        scope.actor,
                        scope.now,
                        contact = DebtContact.of(command.contactName, command.contactPhone, command.contactEmail),
                    )
                debts.insert(debt)
                audit.record(
                    FinanceAuditEvent(
                        scope.id,
                        "finance.debt.created",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "debt",
                        debt.id,
                        scope.now,
                        before = emptyMap(),
                        after = debt.auditSnapshot(),
                    ),
                )
                if (idempotency != null) requests.insert(scope.id, FinanceDebtCreationRequestsRecord(idempotency, debt.id))
                debt.result(scope.today)
            }
        }
}
