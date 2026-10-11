package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.outbound.FinanceLocks
import com.diid.stayflow.finance.application.port.outbound.FinancePolicies
import com.diid.stayflow.finance.domain.model.CashDirection
import com.diid.stayflow.finance.domain.model.CashEntry
import com.diid.stayflow.finance.domain.model.CashShift
import com.diid.stayflow.finance.domain.model.CashShiftMode
import com.diid.stayflow.finance.domain.model.CashTally
import com.diid.stayflow.finance.domain.model.FinanceActorRef
import com.diid.stayflow.finance.domain.model.FinanceAmounts
import com.diid.stayflow.finance.domain.model.PaymentMethod
import com.diid.stayflow.finance.domain.port.outbound.CashEntryRepository
import com.diid.stayflow.finance.domain.port.outbound.CashShiftRepository
import com.diid.stayflow.finance.domain.port.outbound.RowLock
import com.diid.stayflow.finance.domain.service.CashShiftPolicy
import java.time.LocalDate
import java.util.UUID

/** Cash book writes shared by manual lines, voids, settlements and the system ports of billing and inventory. */
class CashBook(
    private val shifts: CashShiftRepository,
    private val entries: CashEntryRepository,
    private val policies: FinancePolicies,
    private val policy: CashShiftPolicy,
    private val locks: FinanceLocks,
    private val days: BusinessDays,
) {
    fun mode(accommodationId: String): CashShiftMode = policies.cashShift(accommodationId).mode

    /** Read-only accounting-date preview; debt aging still uses the hotel calendar. */
    fun businessDate(scope: FinanceScope): LocalDate = days.date(scope)

    /** Joins the financial transaction and guards its accounting date against a concurrent close. */
    fun postingDate(scope: FinanceScope): LocalDate = days.current(scope).date

    /** The business date whose cash day is running for [scope]; a shift of an earlier date still open is overdue. */
    fun cashDate(scope: FinanceScope): LocalDate = policies.cashShift(scope.id).cashDate(scope.accommodation, scope.now)

    /**
     * Runs the shift gate; the open shift is share-locked so a concurrent close counts this line. It is read
     * whatever the current mode: a mode change applies from the next shift.
     */
    fun attach(
        scope: FinanceScope,
        method: PaymentMethod,
    ): String? = gate(scope, method)?.id

    /**
     * Posts a new [entry] in the shift the gate resolves. A cash payout from an open shift first takes that shift's
     * drawer lock, so concurrent payouts are counted one after the other, and may not exceed the cash the drawer
     * holds (`FINANCE_SHIFT_CASH_INSUFFICIENT`); void reversals correct an earlier line and are not checked.
     */
    fun record(
        scope: FinanceScope,
        entry: CashEntry,
    ): CashEntry {
        val date = postingDate(scope)
        val shift = gate(scope, entry.method)
        if (shift != null && entry.method == PaymentMethod.CASH) {
            locks.acquire(scope.id, "finance:cash-drawer:${shift.id}")
            val current = tally(scope.id, shift)
            if (entry.direction == CashDirection.OUT) shift.requireCashFor(entry.amount, current)
            val next =
                if (entry.direction == CashDirection.IN) {
                    current.copy(cashIn = FinanceAmounts.sum(listOf(current.cashIn, entry.amount), "cashIn"))
                } else {
                    current.copy(cashOut = FinanceAmounts.sum(listOf(current.cashOut, entry.amount), "cashOut"))
                }
            shift.expected(next)
        }
        return entry.inShift(shift?.id, date).also(entries::insert)
    }

    /** Voids [entry] (already row-locked) and appends its reversal to the shift the gate resolves now. */
    fun void(
        scope: FinanceScope,
        entry: CashEntry,
        reason: String,
        byOwner: Boolean,
        actor: FinanceActorRef,
    ): Pair<CashEntry, CashEntry> {
        entry.requireVoidable(byOwner)
        val date = postingDate(scope)
        val shift = gate(scope, entry.method)
        val shiftId = shift?.id
        if (shift != null && entry.method == PaymentMethod.CASH) {
            locks.acquire(scope.id, "finance:cash-drawer:${shift.id}")
        }
        val (voided, reversal) = entry.void(reason, byOwner, UUID.randomUUID().toString(), shiftId, date, actor, scope.now)
        entries.update(voided)
        entries.insert(reversal)
        if (shift != null && entry.method == PaymentMethod.CASH) shift.expected(tally(scope.id, shift))
        return voided to reversal
    }

    private fun gate(
        scope: FinanceScope,
        method: PaymentMethod,
    ): CashShift? {
        val settings = policies.cashShift(scope.id)
        val open = shifts.findOpen(scope.id, RowLock.SHARE)
        return policy.attach(settings.mode, open, method, settings.cashDate(scope.accommodation, scope.now))?.let { open }
    }

    fun tally(
        accommodationId: String,
        shift: CashShift,
    ): CashTally = tallies(accommodationId, listOf(shift))[shift.id] ?: CashTally.EMPTY

    fun tallies(
        accommodationId: String,
        shifts: List<CashShift>,
    ): Map<String, CashTally> = if (shifts.isEmpty()) emptyMap() else this.shifts.tallies(accommodationId, shifts.map { it.id }.toSet())
}
