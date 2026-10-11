package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadBookingUseCase
import com.diid.stayflow.booking.application.query.BookingQuery
import com.diid.stayflow.booking.application.result.BookingDetailResult

class ReadBookingService(
    private val access: BookingAccess,
    private val views: BookingViews,
) : ReadBookingUseCase {
    override fun execute(query: BookingQuery): BookingDetailResult =
        bookingOperation {
            val scope = access.require(query.accommodationId, BookingPermission.BOOKING_READ)
            views.detail(scope, query.bookingId)
        }
}
