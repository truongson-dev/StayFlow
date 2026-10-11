package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.CancelCheckoutCommand
import com.diid.stayflow.booking.application.port.inbound.CancelCheckoutUseCase
import com.diid.stayflow.booking.application.result.CheckoutResult

/**
 * `POST /bookings/{id}/checkout/cancel[?bookingRoomId=]` by the front desk (B73), with the permission that initiates it:
 * the booking's checkout, or only one room's guest checkout request.
 */
class CancelCheckoutService(
    private val access: BookingAccess,
    private val flow: CheckoutFlow,
) : CancelCheckoutUseCase {
    override fun execute(command: CancelCheckoutCommand): CheckoutResult =
        bookingOperation {
            val scope = access.require(command.accommodationId, BookingPermission.STAY_CHECK_OUT, write = true)
            val room = command.bookingRoomId?.trim()
            if (room == null) flow.cancel(scope, command.bookingId) else flow.cancelRoomRequest(scope, command.bookingId, room)
        }
}
