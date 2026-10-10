package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.command.VoidCashEntryCommand
import com.diid.stayflow.finance.application.port.inbound.VoidCashEntryUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceAudit
import com.diid.stayflow.finance.application.port.outbound.FinanceAuditEvent
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.result.VoidCashEntryResult
import com.diid.stayflow.finance.domain.exception.missing
import com.diid.stayflow.finance.domain.model.CashEntry
import com.diid.stayflow.finance.domain.model.FinancePermission
import com.diid.stayflow.finance.domain.port.outbound.CashEntryRepository
import com.diid.stayflow.finance.domain.port.outbound.RowLock

/** Manual void; lines owned by a payment, settlement or walk-in order are reversed only by their owner. */
class VoidCashEntryService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val entries: CashEntryRepository,
    private val book: CashBook,
    private val audit: FinanceAudit,
) : VoidCashEntryUseCase {
    override fun execute(command: VoidCashEntryCommand) =
        financeOperation {
            work.execute {
                val scope = access.require(command.accommodationId, FinancePermission.ENTRY_VOID, write = true)
                val reason = CashEntry.voidReason(command.reason)
                val entry = entries.find(scope.id, command.entryId, RowLock.UPDATE) ?: missing("Cash entry not found")
                val (voided, reversal) = book.void(scope, entry, reason, byOwner = false, actor = scope.author())
                audit.record(
                    FinanceAuditEvent(
                        scope.id,
                        "finance.cash_entry.voided",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "cash_entry",
                        entry.id,
                        scope.now,
                        before =
                            mapOf("voided" to false),
                        after = mapOf("voided" to true),
                        reason = reason,
                        details = mapOf("reversalId" to reversal.id),
                    ),
                )
                VoidCashEntryResult(voided.result(), reversal.result())
            }
        }
}
