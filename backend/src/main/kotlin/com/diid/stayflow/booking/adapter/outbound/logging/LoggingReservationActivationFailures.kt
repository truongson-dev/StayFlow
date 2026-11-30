package com.diid.stayflow.booking.adapter.outbound.logging

import com.diid.stayflow.booking.application.port.outbound.ReservationActivationFailures
import org.slf4j.LoggerFactory

class LoggingReservationActivationFailures : ReservationActivationFailures {
    private val logger = LoggerFactory.getLogger(javaClass)

    override fun report(
        reservationId: String,
        failure: Exception,
    ) {
        logger.warn("Could not activate reservation {}", reservationId, failure)
    }
}
