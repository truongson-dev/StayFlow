package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.CheckoutStepCommand
import com.diid.stayflow.booking.application.port.inbound.SkipCheckoutInspectionUseCase
import com.diid.stayflow.booking.application.result.CheckoutResult

/** `POST /bookings/{id}/checkout/inspection-skipped` by the front desk: the booking goes on without inspecting. */
class SkipCheckoutInspectionService(
    private val access: BookingAccess,
    private val flow: CheckoutFlow,
) : SkipCheckoutInspectionUseCase {
    override fun execute(command: CheckoutStepCommand): CheckoutResult =
        bookingOperation {
            val scope = access.require(command.accommodationId, BookingPermission.STAY_CHECK_OUT, write = true)
            flow.skipInspection(scope, command.bookingId)
        }
}
