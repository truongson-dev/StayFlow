package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.command.ReverseOwnedCashEntryCommand
import com.diid.stayflow.finance.application.port.inbound.ReverseOwnedCashEntryUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.result.ReversedCashEntryResult
import com.diid.stayflow.finance.domain.exception.invalidField
import com.diid.stayflow.finance.domain.exception.missing
import com.diid.stayflow.finance.domain.model.CashEntry
import com.diid.stayflow.finance.domain.model.CashEntryRef
import com.diid.stayflow.finance.domain.model.CashRefType
import com.diid.stayflow.finance.domain.model.FinanceActorRef
import com.diid.stayflow.finance.domain.model.parseEnum
import com.diid.stayflow.finance.domain.port.outbound.CashEntryRepository
import com.diid.stayflow.finance.domain.port.outbound.RowLock

class ReverseOwnedCashEntryService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val entries: CashEntryRepository,
    private val book: CashBook,
) : ReverseOwnedCashEntryUseCase {
    override fun execute(command: ReverseOwnedCashEntryCommand) =
        financeOperation {
            work.execute {
                val actor = FinanceActorRef(command.actor.type, command.actor.id)
                val scope = access.system(command.accommodationId, actor, write = true)
                val refType = parseEnum(CashRefType.entries, command.refType, "refType")
                if (!refType.owned) invalidField("refType", "Only owned cash lines are reversed by their owner")
                val reason = CashEntry.voidReason(command.reason)
                val entry =
                    entries.findByRef(scope.id, CashEntryRef(refType, command.refId), RowLock.UPDATE)
                        ?: missing("Cash entry not found")
                val (voided, reversal) = book.void(scope, entry, reason, byOwner = true, actor = actor)
                ReversedCashEntryResult(voided.id, reversal.id, reversal.shiftId)
            }
        }
}
