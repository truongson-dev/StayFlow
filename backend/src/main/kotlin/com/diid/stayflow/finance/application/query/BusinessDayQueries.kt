package com.diid.stayflow.finance.application.query

import java.time.LocalDate

data class BusinessDayHistoryQuery(
    val accommodationId: String,
    val before: LocalDate? = null,
    val size: Int = 20,
)

data class ClosedBusinessDayQuery(
    val accommodationId: String,
    val date: LocalDate,
)
