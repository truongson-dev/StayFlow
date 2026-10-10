package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.command.CloseCashShiftCommand
import com.diid.stayflow.finance.application.port.inbound.CloseCashShiftUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceAudit
import com.diid.stayflow.finance.application.port.outbound.FinanceAuditEvent
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.domain.exception.missing
import com.diid.stayflow.finance.domain.model.CashCloseMethod
import com.diid.stayflow.finance.domain.model.CashDenominations
import com.diid.stayflow.finance.domain.model.FinancePermission
import com.diid.stayflow.finance.domain.model.parseEnum
import com.diid.stayflow.finance.domain.port.outbound.CashShiftRepository
import com.diid.stayflow.finance.domain.port.outbound.RowLock

class CloseCashShiftService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val shifts: CashShiftRepository,
    private val book: CashBook,
    private val audit: FinanceAudit,
) : CloseCashShiftUseCase {
    override fun execute(command: CloseCashShiftCommand) =
        financeOperation {
            work.execute {
                val scope = access.require(command.accommodationId, FinancePermission.SHIFT_CLOSE, write = true)
                val method = parseEnum(CashCloseMethod.entries, command.closeMethod, "closeMethod")
                val denominations = command.countedDenominations?.let(CashDenominations::of)
                // The row lock waits for lines being attached under the shift gate, so the tally below includes them.
                val shift = shifts.find(scope.id, command.shiftId, RowLock.UPDATE) ?: missing("Cash shift not found")
                val tally = book.tally(scope.id, shift)
                val closed = shift.close(method, denominations, command.handoverNote, tally, scope.author(), scope.now)
                shifts.update(closed)
                audit.record(
                    FinanceAuditEvent(
                        scope.id,
                        "finance.cash_shift.closed",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "cash_shift",
                        closed.id,
                        scope.now,
                        before = shift.auditSnapshot(),
                        after = closed.auditSnapshot(),
                        reason = command.handoverNote,
                    ),
                )
                closed.result(tally, book.cashDate(scope))
            }
        }
}
