package com.diid.stayflow.finance.domain.port.outbound

import com.diid.stayflow.finance.domain.model.CashShift
import com.diid.stayflow.finance.domain.model.CashShiftFilter
import com.diid.stayflow.finance.domain.model.CashTally
import com.diid.stayflow.finance.domain.model.FinancePage
import com.diid.stayflow.finance.domain.model.FinanceSlice
import java.time.Instant
import java.time.LocalDate

enum class RowLock {
    NONE,

    /** Blocks a concurrent close while a line is attached to the shift. */
    SHARE,
    UPDATE,
}

interface CashShiftRepository {
    fun findOpen(
        accommodationId: String,
        lock: RowLock = RowLock.NONE,
    ): CashShift?

    fun find(
        accommodationId: String,
        id: String,
        lock: RowLock = RowLock.NONE,
    ): CashShift?

    fun lastSequence(
        accommodationId: String,
        businessDate: LocalDate,
    ): Int?

    fun insert(shift: CashShift)

    fun update(shift: CashShift)

    fun list(
        accommodationId: String,
        filter: CashShiftFilter,
        page: FinancePage,
    ): FinanceSlice<CashShift>

    /** The shift open at [at]: opened by then and not closed until after it. */
    fun openAt(
        accommodationId: String,
        at: Instant,
    ): CashShift?

    fun closedBetween(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
    ): List<CashShift>

    fun tallies(
        accommodationId: String,
        shiftIds: Set<String>,
    ): Map<String, CashTally>
}
