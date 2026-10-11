package com.diid.stayflow.booking.adapter.outbound.logging

import com.diid.stayflow.booking.application.port.outbound.BookingJobFailures
import com.diid.stayflow.booking.application.result.BookingOperationException
import org.slf4j.LoggerFactory

/** One WARN per failed booking with its id and failure code or type; never messages that could carry personal data. */
class LoggingBookingJobFailures : BookingJobFailures {
    private val logger = LoggerFactory.getLogger(javaClass)

    override fun report(
        job: String,
        bookingId: String,
        failure: Exception,
    ) {
        val reason = (failure as? BookingOperationException)?.code ?: failure.javaClass.name
        logger.warn("Booking job {} skipped booking {}: {}", job, bookingId, reason)
    }
}
