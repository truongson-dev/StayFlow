package com.diid.stayflow.booking.application.result

import java.time.Instant

data class ReservationHistoryCoverageResult(
    val complete: Boolean,
    val knownFrom: Instant?,
)
