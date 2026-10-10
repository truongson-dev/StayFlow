package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.CheckoutStepCommand
import com.diid.stayflow.booking.application.port.inbound.RequestCheckoutInspectionUseCase
import com.diid.stayflow.booking.application.result.CheckoutResult

/** `POST /bookings/{id}/checkout/inspection-requested` by the front desk: the booking's rooms go to inspection. */
class RequestCheckoutInspectionService(
    private val access: BookingAccess,
    private val flow: CheckoutFlow,
) : RequestCheckoutInspectionUseCase {
    override fun execute(command: CheckoutStepCommand): CheckoutResult =
        bookingOperation {
            val scope = access.require(command.accommodationId, BookingPermission.STAY_CHECK_OUT, write = true)
            flow.requestInspection(scope, command.bookingId)
        }
}
