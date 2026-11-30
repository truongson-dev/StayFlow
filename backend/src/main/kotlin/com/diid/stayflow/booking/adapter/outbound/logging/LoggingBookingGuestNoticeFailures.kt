package com.diid.stayflow.booking.adapter.outbound.logging

import com.diid.stayflow.booking.application.port.outbound.BookingGuestNoticeFailures
import org.slf4j.LoggerFactory

/** One WARN per booking mail that could not be prepared, with the booking id only. */
class LoggingBookingGuestNoticeFailures : BookingGuestNoticeFailures {
    private val logger = LoggerFactory.getLogger(javaClass)

    override fun report(bookingId: String) {
        logger.warn("Booking mail could not be prepared for booking {}", bookingId)
    }
}
