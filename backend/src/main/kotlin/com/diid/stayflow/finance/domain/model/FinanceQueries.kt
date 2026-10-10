package com.diid.stayflow.finance.domain.model

import com.diid.stayflow.finance.domain.exception.invalidField
import java.time.Instant
import java.time.LocalDate

/** Offset page; the repository reads one extra row to answer [FinanceSlice.hasNext]. */
data class FinancePage(
    val page: Int = 0,
    val size: Int = 20,
) {
    init {
        if (page < 0) invalidField("page", "page must not be negative")
        if (size !in 1..100) invalidField("size", "size must be between 1 and 100")
    }

    val offset get() = page.toLong() * size
}

data class FinanceSlice<T>(
    val items: List<T>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
) {
    fun <R> map(transform: (T) -> R) = FinanceSlice(items.map(transform), page, size, hasNext)
}

/** Inclusive business-date range; either end may be open. */
data class BusinessDateRange(
    val from: LocalDate?,
    val to: LocalDate?,
) {
    init {
        if (from != null && to != null && from > to) invalidField("from", "from must not be after to")
    }
}

data class CashShiftFilter(
    val status: CashShiftStatus? = null,
    val dates: BusinessDateRange = BusinessDateRange(null, null),
)

data class CashEntryFilter(
    val direction: CashDirection? = null,
    val group: CashGroup? = null,
    val method: PaymentMethod? = null,
    val shiftId: String? = null,
    val dates: BusinessDateRange = BusinessDateRange(null, null),
)

data class DebtFilter(
    val kind: DebtKind? = null,
    val status: DebtStatus? = null,
)

/** One summed bucket of the cash book. */
data class CashTotal(
    val direction: CashDirection,
    val group: CashGroup,
    val method: PaymentMethod,
    val amount: Long,
    val entryCount: Long,
)

/** The cash book lines entered in one hour of the accommodation's clock ([hour] is its first instant), summed per direction, group and method. */
data class CashHourTotal(
    val hour: Instant,
    val direction: CashDirection,
    val group: CashGroup,
    val method: PaymentMethod,
    val amount: Long,
    val entryCount: Long,
)

/** An active staff member with a live work shift who may close a cash shift; [expectedEndAt] ends that work shift. */
data class OnDutyCloser(
    val staffId: String,
    val expectedEndAt: Instant,
)
