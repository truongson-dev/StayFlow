package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.CheckoutStepCommand
import com.diid.stayflow.booking.application.port.inbound.InitiateCheckoutUseCase
import com.diid.stayflow.booking.application.result.CheckoutResult
import com.diid.stayflow.booking.domain.model.CheckoutTrigger

/** `POST /bookings/{id}/checkout/initiate` by the front desk. */
class InitiateCheckoutService(
    private val access: BookingAccess,
    private val flow: CheckoutFlow,
) : InitiateCheckoutUseCase {
    override fun execute(command: CheckoutStepCommand): CheckoutResult =
        bookingOperation {
            val scope = access.require(command.accommodationId, BookingPermission.STAY_CHECK_OUT, write = true)
            flow.initiate(scope, command.bookingId, CheckoutTrigger.RECEPTION)
        }
}
