package com.diid.stayflow.pricing.application.query

import java.time.LocalDate

/** Inclusive business dates in the accommodation time zone. */
data class VoucherUsageFactsQuery(
    val accommodationId: String,
    val from: LocalDate,
    val to: LocalDate,
)
