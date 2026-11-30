package com.diid.stayflow.billing.application.query

/** Internal financial projection of one folio, named by its id or as a booking's only folio. */
data class FolioFinancialScopeQuery(
    val accommodationId: String,
    val folioId: String? = null,
    val bookingId: String? = null,
)

/** Every folio covering a stay, or every folio of a booking. */
data class FolioFinancialScopesQuery(
    val accommodationId: String,
    val reservationId: String? = null,
    val bookingId: String? = null,
)
