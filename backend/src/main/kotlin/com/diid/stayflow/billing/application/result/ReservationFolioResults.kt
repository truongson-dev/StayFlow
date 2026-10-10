package com.diid.stayflow.billing.application.result

/** A room on a folio and the kinds of money the folio takes for it. */
data class FolioCoverResult(
    val reservationId: String,
    val kinds: List<String>,
)

data class FolioAccountResult(
    val folio: FolioResult,
    val rooms: List<FolioCoverResult>,
)

/** A stay's or booking's folios and how the group pays. */
data class BookingFoliosResult(
    val mode: String,
    val folios: List<FolioAccountResult>,
)

/** A known debtor; [remaining] is null for an actor who may not read debts. */
data class ReceivablePartyResult(
    val name: String,
    val contactName: String?,
    val contactPhone: String?,
    val contactEmail: String?,
    val remaining: Long?,
)

data class ReservationSettlementCheckResult(
    val folioId: String,
    val balance: Long,
    val mustSettle: Boolean,
    val reservationId: String?,
)
