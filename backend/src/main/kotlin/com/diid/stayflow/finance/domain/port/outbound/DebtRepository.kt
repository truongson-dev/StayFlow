package com.diid.stayflow.finance.domain.port.outbound

import com.diid.stayflow.finance.domain.model.Debt
import com.diid.stayflow.finance.domain.model.DebtFilter
import com.diid.stayflow.finance.domain.model.DebtReminderStage
import com.diid.stayflow.finance.domain.model.DebtSettlement
import com.diid.stayflow.finance.domain.model.DebtSource
import com.diid.stayflow.finance.domain.model.FinancePage
import com.diid.stayflow.finance.domain.model.FinanceSlice
import com.diid.stayflow.finance.domain.model.ReceivableParty
import java.time.LocalDate

interface DebtRepository {
    fun find(
        accommodationId: String,
        id: String,
        lock: RowLock = RowLock.NONE,
    ): Debt?

    fun findActiveBySource(
        accommodationId: String,
        source: DebtSource,
        lock: RowLock = RowLock.NONE,
    ): Debt?

    /** Highest sequence among codes starting with [prefix] (`CN26-`); callers hold the code lock. */
    fun lastCodeSequence(
        accommodationId: String,
        prefix: String,
    ): Int?

    fun insert(debt: Debt)

    fun update(debt: Debt)

    fun list(
        accommodationId: String,
        filter: DebtFilter,
        page: FinancePage,
    ): FinanceSlice<Debt>

    /** OPEN and PARTIAL debts. */
    fun outstanding(accommodationId: String): List<Debt>

    /** Σ remaining of active AP debts per supplier; suppliers without debt are absent. */
    fun supplierPayables(
        accommodationId: String,
        supplierIds: Set<String>,
    ): Map<String, Long>

    /**
     * Parties of the accommodation's standing receivables whose name contains [search] ignoring accents and case
     * (null: every party), the most recently named first, at most [limit].
     */
    fun receivableParties(
        accommodationId: String,
        search: String?,
        limit: Int,
    ): List<ReceivableParty>

    fun findSettlementByKey(
        accommodationId: String,
        key: String,
    ): DebtSettlement?

    fun insertSettlement(settlement: DebtSettlement)

    /**
     * Unpaid supplier payables whose reminder may still be owed: due on or before [dueSoonBy] with the due-soon reminder of
     * their current due date not announced, or due on or before [overdueBy] with the overdue one not announced. Ordered by
     * due date then id, strictly after [after] (null: from the start), at most [limit]. Each accommodation has its own
     * date, so the caller bounds the scan with the widest date any of them can have and works out the stage itself.
     */
    fun payablesToRemind(
        dueSoonBy: LocalDate,
        overdueBy: LocalDate,
        after: ReminderCursor?,
        limit: Int,
    ): List<Debt>

    /**
     * Marks [stage] of the payable as announced for [dueDate]; true only for the one caller that did it. Announcing
     * [DebtReminderStage.OVERDUE] also closes [DebtReminderStage.DUE_SOON], which a late payable no longer needs. False when the
     * stage was announced already, the payable was paid or voided, or its due date moved meanwhile.
     */
    fun claimReminder(
        id: String,
        stage: DebtReminderStage,
        dueDate: LocalDate,
    ): Boolean
}

/** Position in the reminder scan: the last payable handled. */
data class ReminderCursor(
    val dueDate: LocalDate,
    val id: String,
)
