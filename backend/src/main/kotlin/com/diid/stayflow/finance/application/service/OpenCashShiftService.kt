package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.command.OpenCashShiftCommand
import com.diid.stayflow.finance.application.port.inbound.OpenCashShiftUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceAudit
import com.diid.stayflow.finance.application.port.outbound.FinanceAuditEvent
import com.diid.stayflow.finance.application.port.outbound.FinanceLocks
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.domain.model.CashShift
import com.diid.stayflow.finance.domain.model.CashTally
import com.diid.stayflow.finance.domain.model.FinancePermission
import com.diid.stayflow.finance.domain.port.outbound.CashShiftRepository
import com.diid.stayflow.finance.domain.service.CashShiftPolicy
import java.time.Clock
import java.util.UUID

class OpenCashShiftService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val locks: FinanceLocks,
    private val shifts: CashShiftRepository,
    private val book: CashBook,
    private val policy: CashShiftPolicy,
    private val clock: Clock,
    private val audit: FinanceAudit,
) : OpenCashShiftUseCase {
    override fun execute(command: OpenCashShiftCommand) =
        financeOperation {
            work.execute {
                val scope = access.require(command.accommodationId, FinancePermission.SHIFT_OPEN, write = true)
                val date = book.postingDate(scope)
                // Serializes openings per accommodation; the one-open-shift index backs this up.
                locks.acquire(scope.id, "finance:cash-shift")
                val lockedScope = FinanceScope(scope.accommodation, scope.actor, clock.instant())
                policy.requireCurrentBusinessDate(date, book.cashDate(lockedScope))
                val mode = book.mode(scope.id)
                val sequence = policy.nextSequence(mode, shifts.findOpen(scope.id), shifts.lastSequence(scope.id, date))
                val shift =
                    CashShift.open(
                        UUID.randomUUID().toString(),
                        scope.id,
                        mode,
                        date,
                        sequence,
                        command.openingCash,
                        command.note,
                        scope.author(),
                        lockedScope.now,
                    )
                shifts.insert(shift)
                audit.record(
                    FinanceAuditEvent(
                        scope.id,
                        "finance.cash_shift.opened",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "cash_shift",
                        shift.id,
                        lockedScope.now,
                        before = emptyMap(),
                        after = shift.auditSnapshot(),
                    ),
                )
                shift.result(CashTally.EMPTY, book.cashDate(lockedScope))
            }
        }
}
