package com.diid.stayflow.finance.domain.service

import com.diid.stayflow.finance.domain.exception.conflict
import java.time.LocalDate

/** Closing advances accounting one date at a time; occupied folios and unpaid debts may carry forward. */
class BusinessDayClosingPolicy {
    fun nextDate(
        current: LocalDate,
        expected: LocalDate,
        latestClosableDate: LocalDate,
        unresolvedDepartures: Boolean,
        unresolvedArrivals: Boolean,
        openCashShift: Boolean,
        inconsistentRooms: Boolean,
    ): LocalDate {
        if (expected != current) {
            conflict("Business date changed; reload the closing checklist", "FINANCE_BUSINESS_DATE_CHANGED")
        }
        if (current > latestClosableDate) {
            conflict("Business day has not reached its configured closing time", "FINANCE_BUSINESS_DAY_NOT_DUE")
        }
        val blockers =
            buildList {
                if (unresolvedDepartures) add("departures")
                if (unresolvedArrivals) add("arrivals")
                if (openCashShift) add("cashShift")
                if (inconsistentRooms) add("roomOccupancy")
            }
        if (blockers.isNotEmpty()) {
            conflict("Resolve the closing checklist before closing this day", "FINANCE_BUSINESS_DAY_BLOCKED", mapOf("blockers" to blockers))
        }
        return current.plusDays(1)
    }
}
