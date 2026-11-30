package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.command.SettleDebtCommand
import com.diid.stayflow.finance.application.port.inbound.SettleDebtUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceAudit
import com.diid.stayflow.finance.application.port.outbound.FinanceAuditEvent
import com.diid.stayflow.finance.application.port.outbound.FinanceLocks
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.result.SettleDebtResult
import com.diid.stayflow.finance.domain.exception.missing
import com.diid.stayflow.finance.domain.model.CashEntry
import com.diid.stayflow.finance.domain.model.CashEntryRef
import com.diid.stayflow.finance.domain.model.CashIdempotency
import com.diid.stayflow.finance.domain.model.CashRefType
import com.diid.stayflow.finance.domain.model.DebtSettlement
import com.diid.stayflow.finance.domain.model.FinancePermission
import com.diid.stayflow.finance.domain.model.PaymentMethod
import com.diid.stayflow.finance.domain.port.outbound.DebtRepository
import com.diid.stayflow.finance.domain.port.outbound.RowLock
import java.util.UUID

/** AR collects `IN / OTHER_IN`, AP pays `OUT / SUPPLIER`; the settlement owns its cash line. */
class SettleDebtService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val locks: FinanceLocks,
    private val debts: DebtRepository,
    private val book: CashBook,
    private val audit: FinanceAudit,
) : SettleDebtUseCase {
    override fun execute(command: SettleDebtCommand) =
        financeOperation {
            work.execute {
                val scope = access.require(command.accommodationId, FinancePermission.DEBT_SETTLE, write = true)
                val idempotency =
                    CashIdempotency(
                        command.idempotencyKey,
                        fingerprint(
                            command.debtId,
                            command.amount,
                            command.method,
                            command.reference?.trim()?.takeIf { it.isNotEmpty() },
                            command.note?.trim()?.takeIf { it.isNotEmpty() },
                        ),
                    )
                locks.acquire(scope.id, "finance:settlement:${idempotency.key}")
                val stored = debts.findSettlementByKey(scope.id, idempotency.key)
                if (stored != null) {
                    stored.idempotency.requireSameRequest(idempotency)
                    val debt = debts.find(scope.id, stored.debtId) ?: missing("Debt not found")
                    SettleDebtResult(stored.result(), debt.result(scope.today))
                } else {
                    settle(scope, command, idempotency)
                }
            }
        }

    private fun settle(
        scope: FinanceScope,
        command: SettleDebtCommand,
        idempotency: CashIdempotency,
    ): SettleDebtResult {
        val debt = debts.find(scope.id, command.debtId, RowLock.UPDATE) ?: missing("Debt not found")
        val method = PaymentMethod.parse(command.method)
        val settled = debt.settle(command.amount, scope.now)
        val actor = scope.author()
        val settlementId = UUID.randomUUID().toString()
        val entry =
            CashEntry.record(
                UUID.randomUUID().toString(),
                scope.id,
                null,
                scope.today,
                debt.kind.settlementDirection,
                debt.kind.settlementGroup,
                command.amount,
                method,
                CashEntryRef(CashRefType.DEBT_SETTLEMENT, settlementId),
                debt.settlementNote(command.reference, command.note),
                null,
                actor,
                scope.now,
            )
        val settlement =
            DebtSettlement.record(
                settlementId,
                debt,
                command.amount,
                method,
                entry.id,
                command.reference,
                command.note,
                idempotency,
                actor,
                scope.now,
            )
        book.record(scope, entry)
        debts.insertSettlement(settlement)
        debts.update(settled)
        audit.record(
            FinanceAuditEvent(
                scope.id,
                "finance.debt.settled",
                scope.actor?.type ?: "SYSTEM",
                scope.actor?.id,
                "debt",
                debt.id,
                scope.now,
                before = debt.auditSnapshot(),
                after = settled.auditSnapshot(),
                links =
                    mapOf("cash_entry" to entry.id),
                details = mapOf("amount" to command.amount, "settlementId" to settlement.id),
            ),
        )
        return SettleDebtResult(settlement.result(), settled.result(scope.today))
    }
}
