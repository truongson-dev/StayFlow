package com.diid.stayflow.finance.application.query

import java.time.Instant
import java.time.LocalDate

data class FinanceScopeQuery(
    val accommodationId: String,
)

/** Receivable parties of one accommodation by name; a blank [search] lists the latest ones. */
data class SearchReceivablePartiesQuery(
    val accommodationId: String,
    val search: String?,
    val size: Int = 20,
)

data class CashShiftQuery(
    val accommodationId: String,
    val shiftId: String,
)

data class ListCashShiftsQuery(
    val accommodationId: String,
    val status: String? = null,
    val from: LocalDate? = null,
    val to: LocalDate? = null,
    val page: Int = 0,
    val size: Int = 20,
)

data class ListCashEntriesQuery(
    val accommodationId: String,
    val direction: String? = null,
    val group: String? = null,
    val method: String? = null,
    val shiftId: String? = null,
    val from: LocalDate? = null,
    val to: LocalDate? = null,
    val page: Int = 0,
    val size: Int = 20,
)

/** The list filters of [ListCashEntriesQuery], without paging. */
data class CashSummaryQuery(
    val accommodationId: String,
    val from: LocalDate? = null,
    val to: LocalDate? = null,
    val direction: String? = null,
    val group: String? = null,
    val method: String? = null,
    val shiftId: String? = null,
)

data class ListDebtsQuery(
    val accommodationId: String,
    val kind: String? = null,
    val status: String? = null,
    val page: Int = 0,
    val size: Int = 20,
)

/**
 * Inclusive business dates, at most 366 days. With [openAt] the open shift is the one open at that past instant
 * (R6-web-05), else the one open now.
 */
data class CashFactsQuery(
    val accommodationId: String,
    val from: LocalDate,
    val to: LocalDate,
    val openAt: Instant? = null,
)

/** The cash book lines entered in `[from, until)`, at most 367 days long. */
data class CashHourFactsQuery(
    val accommodationId: String,
    val from: Instant,
    val until: Instant,
)

data class SupplierPayablesQuery(
    val accommodationId: String,
    val supplierIds: Set<String>,
)

data class ReceivablePartiesQuery(
    val accommodationId: String,
    val debtIds: Set<String>,
)

/** The cash line an owner recorded under a client retry key. */
data class CashEntryByIdempotencyKeyQuery(
    val accommodationId: String,
    val idempotencyKey: String,
)

/** Transactional source balances for an owning context; source IDs are locked in stable order. */
data class ReceivableBalancesQuery(
    val accommodationId: String,
    val sourceType: String,
    val sourceIds: Set<String>,
    val lock: Boolean = true,
    val debtIds: Map<String, String> = emptyMap(),
)
