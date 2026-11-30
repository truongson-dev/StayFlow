package com.diid.stayflow.billing.application.port.outbound

fun interface BillingRefundNoticeFailures {
    /** Reports a refund notice that could not be prepared; the booking id only, never the guest's contact. */
    fun report(bookingId: String)
}
