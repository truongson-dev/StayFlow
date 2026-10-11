package com.diid.stayflow.billing.adapter.outbound.logging

import com.diid.stayflow.billing.application.port.outbound.BillingRefundNoticeFailures
import org.slf4j.LoggerFactory

/** One WARN per refund notice that could not be prepared, with the booking id only. */
class LoggingBillingRefundNoticeFailures : BillingRefundNoticeFailures {
    private val logger = LoggerFactory.getLogger(javaClass)

    override fun report(bookingId: String) {
        logger.warn("Refund notice could not be prepared for booking {}", bookingId)
    }
}
