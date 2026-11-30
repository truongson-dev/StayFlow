package com.diid.stayflow.finance

import com.diid.stayflow.finance.domain.exception.FinanceFailure
import com.diid.stayflow.finance.domain.service.BusinessDayClosingPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.time.LocalDate

class BusinessDayClosingPolicyTest {
    private val policy = BusinessDayClosingPolicy()
    private val day = LocalDate.of(2026, 12, 31)

    @Test fun `closing advances one day across year boundary even when hotel is several days behind`() {
        assertEquals(day.plusDays(1), policy.nextDate(day, day, day.plusDays(3), false, false, false, false))
    }

    @Test fun `stale retry cannot close the following day`() {
        val failure =
            assertThrows<FinanceFailure> {
                policy.nextDate(day.plusDays(1), day, day.plusDays(3), false, false, false, false)
            }
        assertEquals("FINANCE_BUSINESS_DATE_CHANGED", failure.code)
    }

    @Test fun `cannot close before the configured cutoff`() {
        val failure =
            assertThrows<FinanceFailure> {
                policy.nextDate(day, day, day.minusDays(1), false, false, false, false)
            }
        assertEquals("FINANCE_BUSINESS_DAY_NOT_DUE", failure.code)
    }

    @Test fun `checklist returns every unresolved blocker so staff can resolve them together`() {
        val failure =
            assertThrows<FinanceFailure> {
                policy.nextDate(day, day, day, true, true, true, true)
            }
        assertEquals("FINANCE_BUSINESS_DAY_BLOCKED", failure.code)
        assertEquals(listOf("departures", "arrivals", "cashShift", "roomOccupancy"), failure.params["blockers"])
    }
}
