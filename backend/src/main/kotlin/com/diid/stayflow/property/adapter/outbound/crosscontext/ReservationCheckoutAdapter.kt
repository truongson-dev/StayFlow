package com.diid.stayflow.property.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.command.FinalizePmsCheckoutCommand
import com.diid.stayflow.booking.application.port.inbound.FinalizePmsCheckoutUseCase
import com.diid.stayflow.booking.application.result.ReservationOperationException
import com.diid.stayflow.property.application.port.outbound.PropertyPmsCheckout
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind

class ReservationCheckoutAdapter(
    private val checkout: FinalizePmsCheckoutUseCase,
) : PropertyPmsCheckout {
    override fun finalize(
        accommodationId: String,
        roomId: String,
    ) {
        try {
            checkout.execute(FinalizePmsCheckoutCommand(accommodationId, roomId))
        } catch (failure: ReservationOperationException) {
            throw PropertyFailure("PMS_CHECKOUT_UNAVAILABLE", PropertyFailureKind.UNAVAILABLE, "Could not finalize PMS checkout")
        }
    }
}
