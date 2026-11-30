package com.diid.stayflow.finance.domain.port.outbound

import com.diid.stayflow.finance.domain.model.CashEntry
import com.diid.stayflow.finance.domain.model.CashEntryFilter
import com.diid.stayflow.finance.domain.model.CashEntryRef
import com.diid.stayflow.finance.domain.model.CashHourTotal
import com.diid.stayflow.finance.domain.model.CashTotal
import com.diid.stayflow.finance.domain.model.FinancePage
import com.diid.stayflow.finance.domain.model.FinanceSlice
import java.time.Instant
import java.time.ZoneId

interface CashEntryRepository {
    fun find(
        accommodationId: String,
        id: String,
        lock: RowLock = RowLock.NONE,
    ): CashEntry?

    fun findByIdempotencyKey(
        accommodationId: String,
        key: String,
    ): CashEntry?

    /** The original (non-reversal) line written for [ref], newest first when a document wrote several. */
    fun findByRef(
        accommodationId: String,
        ref: CashEntryRef,
        lock: RowLock = RowLock.NONE,
    ): CashEntry?

    fun insert(entry: CashEntry)

    fun update(entry: CashEntry)

    fun list(
        accommodationId: String,
        filter: CashEntryFilter,
        page: FinancePage,
    ): FinanceSlice<CashEntry>

    /**
     * Sums per direction, group and method. [withoutVoided] leaves out same-business-date voided lines and their
     * reversal lines, which cancel out. Cross-date corrections retain the receipt in its original period and the
     * reversal in the later period; closing history is not rewritten.
     */
    fun totals(
        accommodationId: String,
        filter: CashEntryFilter,
        withoutVoided: Boolean = false,
    ): List<CashTotal>

    /**
     * Sums of the lines entered in `[from, until)` per hour of [zone], direction, group and method. A line voided and
     * reversed inside that span cancels out with its reversal; a reversal of a line from before it stays, as money out.
     */
    fun hourlyTotals(
        accommodationId: String,
        zone: ZoneId,
        from: Instant,
        until: Instant,
    ): List<CashHourTotal>
}
