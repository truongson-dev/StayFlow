package com.diid.stayflow.booking.domain.service

import java.time.Instant
import java.time.temporal.ChronoUnit

/** PostgreSQL timestamps retain microseconds; every restart must differ from its cancelled predecessor at that precision. */
object ReservationCheckoutGeneration {
    fun next(
        previousRequestedAt: Instant?,
        now: Instant,
    ): Instant {
        val current = now.truncatedTo(ChronoUnit.MICROS)
        return previousRequestedAt?.let { previous ->
            maxOf(current, previous.truncatedTo(ChronoUnit.MICROS).plus(1, ChronoUnit.MICROS))
        } ?: current
    }
}
