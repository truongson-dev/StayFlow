package com.diid.stayflow.reporting.application.query

import java.time.Instant
import java.time.LocalDate

data class ReportCatalogQuery(
    val accommodationId: String,
)

/** Business dates; a missing [to] is today, a missing [from] 30 days ending at `to`; at most 366 days. */
data class ReportQuery(
    val accommodationId: String,
    val key: String,
    val from: LocalDate? = null,
    val to: LocalDate? = null,
    val lowStock: Boolean = false,
)

/** A missing [date] is the accommodation's business date today. */
data class DashboardQuery(
    val accommodationId: String,
    val date: LocalDate? = null,
)

/** A missing [date] is the accommodation's business date today. */
data class NightAuditQuery(
    val accommodationId: String,
    val date: LocalDate? = null,
)

/**
 * The first minute [from] and the last minute [to] to look at (both are required, see `AnalyticsPeriod.of`); the
 * comparison is the span of the same length right before.
 */
data class AnalyticsQuery(
    val accommodationId: String,
    val from: Instant? = null,
    val to: Instant? = null,
)
