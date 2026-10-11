package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadCheckoutUseCase
import com.diid.stayflow.booking.application.query.BookingQuery
import com.diid.stayflow.booking.application.result.CheckoutResult

/** `GET /bookings/{id}/checkout`: workflow, expected late check-out surcharge and folio balance. */
class ReadCheckoutService(
    private val access: BookingAccess,
    private val flow: CheckoutFlow,
) : ReadCheckoutUseCase {
    override fun execute(query: BookingQuery): CheckoutResult =
        bookingOperation {
            val scope = access.require(query.accommodationId, BookingPermission.BOOKING_READ)
            flow.read(scope, query.bookingId)
        }
}
