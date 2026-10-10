package com.diid.stayflow.finance.application.port.outbound

import java.time.Instant

/** Server-owned operational facts, read inside the closing transaction. No client-provided readiness flags. */
fun interface FinanceBusinessDayChecks {
    fun read(
        accommodationId: String,
        cutoff: Instant,
    ): List<BusinessDayIssue>
}

/** IDs point to existing Booking/Property objects; financial state remains Finance-owned. */
data class BusinessDayIssue(
    val kind: String,
    val referenceId: String,
    val label: String,
)
