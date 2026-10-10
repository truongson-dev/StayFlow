package com.diid.stayflow.finance

import com.diid.stayflow.finance.domain.exception.FinanceFailure
import com.diid.stayflow.finance.domain.model.FinanceAmounts
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.math.BigDecimal

class FinanceAmountsTest {
    @Test fun `two maximum payouts fail without wrapping to negative two`() {
        val failure =
            assertThrows(FinanceFailure::class.java) {
                FinanceAmounts.sum(listOf(Long.MAX_VALUE, Long.MAX_VALUE), "totalOut")
            }
        assertEquals("FINANCE_AMOUNT_OVERFLOW", failure.code)
        assertEquals("totalOut", failure.params["field"])
    }

    @Test fun `database aggregate conversion and variance reject loss of precision`() {
        assertThrows(FinanceFailure::class.java) { FinanceAmounts.number(BigDecimal("18446744073709551614"), "amount") }
        assertThrows(FinanceFailure::class.java) { FinanceAmounts.difference(Long.MAX_VALUE, -1, "variance") }
        assertEquals(Long.MAX_VALUE, FinanceAmounts.number(BigDecimal.valueOf(Long.MAX_VALUE), "amount"))
        assertEquals(Long.MAX_VALUE, FinanceAmounts.balance(Long.MAX_VALUE, 1, 1))
        assertEquals(-1L, FinanceAmounts.balance(0, 0, 1)) // Negative cash remains an existing business-policy decision.
    }
}
