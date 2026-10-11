package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.ReturnCheckoutKeyCommand
import com.diid.stayflow.booking.application.port.inbound.ReturnCheckoutKeyUseCase
import com.diid.stayflow.booking.application.result.CheckoutResult

/** `POST /bookings/{id}/checkout/key-returned`. */
class ReturnCheckoutKeyService(
    private val access: BookingAccess,
    private val flow: CheckoutFlow,
) : ReturnCheckoutKeyUseCase {
    override fun execute(command: ReturnCheckoutKeyCommand): CheckoutResult =
        bookingOperation {
            val scope = access.require(command.accommodationId, BookingPermission.STAY_CHECK_OUT, write = true)
            flow.returnKey(scope, command.bookingId, command.confirmEarlyDeparture, command.applyLateSurcharge)
        }
}
