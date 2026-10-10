package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.domain.model.BusinessDateRange
import com.diid.stayflow.finance.domain.model.CashDirection
import com.diid.stayflow.finance.domain.model.CashEntryFilter
import com.diid.stayflow.finance.domain.model.CashGroup
import com.diid.stayflow.finance.domain.model.PaymentMethod
import com.diid.stayflow.finance.domain.model.parseEnum
import java.time.LocalDate

/** The cash book filters shared by the list and its summary, so both read the same lines. */
internal fun cashEntryFilter(
    direction: String?,
    group: String?,
    method: String?,
    shiftId: String?,
    from: LocalDate?,
    to: LocalDate?,
) = CashEntryFilter(
    direction?.let { parseEnum(CashDirection.entries, it, "direction") },
    group?.let { parseEnum(CashGroup.entries, it, "group") },
    method?.let { PaymentMethod.parse(it) },
    shiftId?.takeIf { it.isNotBlank() },
    BusinessDateRange(from, to),
)
