package com.diid.stayflow.pricing.domain.model

import java.time.LocalTime

/**
 * `stay.overnight` as pricing reads it: the OVERNIGHT plan sells one night N from [start] on N to [end] on N + 1.
 * Configuration guarantees [end] is before [start], so the window always crosses midnight.
 */
data class OvernightWindow(
    val start: LocalTime,
    val end: LocalTime,
)
