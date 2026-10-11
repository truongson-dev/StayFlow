package com.diid.stayflow.finance.domain.service

import com.diid.stayflow.finance.domain.exception.conflict
import com.diid.stayflow.finance.domain.model.CashShift
import com.diid.stayflow.finance.domain.model.CashShiftMode
import com.diid.stayflow.finance.domain.model.PaymentMethod
import java.time.LocalDate

/** Shift rules shared by every money write: which shift a line joins and how the next shift is numbered. */
class CashShiftPolicy {
    /**
     * The shift gate: an open shift keeps the mode it was opened with until it closes, so it takes the line
     * whatever the current [mode]; without one, `OFF` never attaches. Without a usable open shift only CASH is
     * refused (`FINANCE_SHIFT_REQUIRED`, or `FINANCE_SHIFT_OVERDUE` for a shift whose business date's cash day closed
     * before [cashDate]).
     */
    fun attach(
        mode: CashShiftMode,
        open: CashShift?,
        method: PaymentMethod,
        cashDate: LocalDate,
    ): String? {
        if (open == null && mode == CashShiftMode.OFF) return null
        val cash = method == PaymentMethod.CASH
        return when {
            open == null -> if (cash) conflict("Open a cash shift before taking cash", "FINANCE_SHIFT_REQUIRED") else null
            open.overdue(cashDate) -> if (cash) conflict("Close the overdue cash shift first", "FINANCE_SHIFT_OVERDUE") else null
            else -> open.id
        }
    }

    /** Never open a shift whose own cash window has already ended. Accounting days roll only through day close. */
    fun requireCurrentBusinessDate(
        businessDate: LocalDate,
        cashDate: LocalDate,
    ) {
        if (businessDate < cashDate) {
            conflict(
                "Close the previous business day before opening a cash shift",
                "FINANCE_BUSINESS_DAY_ROLLOVER_REQUIRED",
                mapOf("businessDate" to businessDate.toString(), "currentCashDate" to cashDate.toString()),
            )
        }
    }

    /** DAILY keeps one shift per business date; HANDOVER numbers shifts `max + 1` within the date. */
    fun nextSequence(
        mode: CashShiftMode,
        open: CashShift?,
        lastSequenceToday: Int?,
    ): Int {
        if (mode == CashShiftMode.OFF) conflict("Cash shifts are off for this accommodation", "FINANCE_SHIFT_MODE_OFF")
        if (open != null) conflict("A cash shift is already open", "FINANCE_SHIFT_ALREADY_OPEN")
        return when (mode) {
            CashShiftMode.DAILY -> {
                if (lastSequenceToday != null) {
                    conflict("Today's cash shift is already closed", "FINANCE_DAILY_SHIFT_ALREADY_CLOSED")
                }
                1
            }

            else -> {
                (lastSequenceToday ?: 0) + 1
            }
        }
    }
}
