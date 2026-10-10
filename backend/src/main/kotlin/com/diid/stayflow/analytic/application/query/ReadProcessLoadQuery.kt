package com.diid.stayflow.analytic.application.query

import java.time.LocalDate

data class ReadProcessLoadQuery(
    val accommodationId: String,
    val processId: String,
    val days: Int?,
    val fromDate: LocalDate? = null,
    val toDate: LocalDate? = null,
)
