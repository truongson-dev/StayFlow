package com.diid.stayflow.communication.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.inbound.ReadCheckoutCommunicationContextUseCase
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.communication.application.port.outbound.CheckoutChannelContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationCheckoutContext
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind

class BookingCommunicationContextAdapter(
    private val checkouts: ReadCheckoutCommunicationContextUseCase,
) : CommunicationCheckoutContext {
    override fun read(
        channelId: String,
        accommodationId: String,
    ): CheckoutChannelContext? =
        try {
            checkouts.execute(channelId, accommodationId)?.let {
                CheckoutChannelContext(it.accommodationId, it.reservationId, it.receptionistStaffId, it.readOnly)
            }
        } catch (failure: BookingOperationException) {
            val kind = CommunicationFailureKind.valueOf(failure.kind.name)
            throw CommunicationFailure("COMMUNICATION_CHECKOUT_${kind.name}", kind, "Checkout context is unavailable")
        }
}
