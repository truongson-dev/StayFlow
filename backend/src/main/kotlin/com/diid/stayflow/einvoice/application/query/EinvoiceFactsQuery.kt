package com.diid.stayflow.einvoice.application.query

import java.time.Instant
import java.time.LocalDate

/** Inclusive business dates in the accommodation time zone. */
data class EinvoiceFactsQuery(
    val accommodationId: String,
    val from: LocalDate,
    val to: LocalDate,
    val pendingBefore: Instant? = null,
)
