package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.booking.application.command.BookingActor
import com.diid.stayflow.booking.application.port.outbound.BookingIdentity
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.booking.application.result.BookingOperationFailureKind

class AuthenticationBookingIdentityAdapter(
    private val identities: ReadCurrentIdentityUseCase,
) : BookingIdentity {
    override fun current(): BookingActor {
        val actor =
            bookingContext { identities.execute() }
                ?: throw BookingOperationException(
                    "BOOKING_UNAUTHENTICATED",
                    BookingOperationFailureKind.UNAUTHENTICATED,
                    "Authentication is required",
                )
        return BookingActor(actor.type, actor.id, actor.accommodationId)
    }
}
