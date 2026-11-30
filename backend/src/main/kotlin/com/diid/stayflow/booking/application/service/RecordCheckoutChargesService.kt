package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.RecordCheckoutChargesCommand
import com.diid.stayflow.booking.application.port.inbound.RecordCheckoutChargesUseCase
import com.diid.stayflow.booking.application.result.CheckoutResult

/** `POST /bookings/{id}/checkout/charges`: `lines` may be empty (a 0 VND record still counts); each names its VAT (CO-02). */
class RecordCheckoutChargesService(
    private val access: BookingAccess,
    private val flow: CheckoutFlow,
) : RecordCheckoutChargesUseCase {
    override fun execute(command: RecordCheckoutChargesCommand): CheckoutResult =
        bookingOperation {
            val extras = CheckoutChargeLines.parse(command.lines)
            val scope = access.require(command.accommodationId, BookingPermission.STAY_CHECK_OUT, write = true)
            flow.recordCharges(scope, command.bookingId, extras, command.applyLateSurcharge, command.confirmEarlyDeparture)
        }
}
