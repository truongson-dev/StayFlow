package com.diid.stayflow.booking.domain.exception

/** Only the accommodation/code uniqueness constraint is retryable. */
class ReservationCodeCollision(
    cause: Throwable,
) : RuntimeException("Reservation code already exists", cause)
