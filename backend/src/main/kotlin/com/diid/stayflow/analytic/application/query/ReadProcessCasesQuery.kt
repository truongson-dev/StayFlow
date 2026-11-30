package com.diid.stayflow.analytic.application.query

import java.time.LocalDate

data class ReadProcessCasesQuery(
    val accommodationId: String,
    /** Null lists the cases of every active process. */
    val processId: String?,
    val days: Int?,
    /** `RUNNING`, `COMPLETED`, `ABORTED`, `UNKNOWN` or `ALL`. */
    val status: String,
    val search: String?,
    val page: Int,
    val size: Int,
    /** Whole hotel days; when set they win over [days]. */
    val fromDate: LocalDate? = null,
    val toDate: LocalDate? = null,
)
