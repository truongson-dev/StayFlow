package com.diid.stayflow.billing.application.query

import java.time.Instant
import java.time.LocalDate

/** The folio of one booking in one accommodation. */
data class FolioQuery(
    val accommodationId: String,
    val bookingId: String,
    val lock: Boolean = false,
)

/** Known debtors of one accommodation by name; a blank [search] lists the latest ones. */
data class FindReceivablePartiesQuery(
    val accommodationId: String,
    val search: String?,
    val size: Int,
)

/** The money that moved on one booking's folio at or after [since]. */
data class FolioMovementsQuery(
    val accommodationId: String,
    val bookingId: String?,
    val since: Instant,
    val reservationId: String? = null,
)

/** Posted lines of business dates `[from, to]` and the room lines of [bookingIds] (B38). */
data class PostedRevenueFactsQuery(
    val accommodationId: String,
    val from: LocalDate,
    val to: LocalDate,
    val bookingIds: Set<String>,
    val reservationIds: Set<String> = emptySet(),
)
