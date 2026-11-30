package com.diid.stayflow.booking.application.port.outbound

fun interface BookingGuestNoticeFailures {
    /** Reports a guest mail that could not be prepared; the booking id only, never the guest's contact. */
    fun report(bookingId: String)
}
