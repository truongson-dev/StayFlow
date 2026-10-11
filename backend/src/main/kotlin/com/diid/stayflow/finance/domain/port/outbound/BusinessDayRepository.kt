package com.diid.stayflow.finance.domain.port.outbound

import com.diid.stayflow.finance.domain.model.BusinessDay
import java.time.LocalDate

/** Caller holds the accommodation business-day lock for every write. Closed records are never replaced. */
interface BusinessDayRepository {
    fun current(accommodationId: String): BusinessDay?

    fun find(
        accommodationId: String,
        date: LocalDate,
    ): BusinessDay?

    fun insert(day: BusinessDay)

    fun closedBefore(
        accommodationId: String,
        before: LocalDate?,
        limit: Int,
    ): List<BusinessDay>

    fun close(day: BusinessDay)
}
