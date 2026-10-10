package com.diid.stayflow.booking.adapter.outbound.logging
import com.diid.stayflow.booking.application.port.outbound.ReservationCheckoutFailures
import org.slf4j.LoggerFactory

class LoggingReservationCheckoutFailures : ReservationCheckoutFailures {
    private val logger = LoggerFactory.getLogger(javaClass)

    override fun report(
        reservationId: String,
        failure: Exception,
    ) {
        logger.warn("Could not finalize reservation {}", reservationId, failure)
    }
}
