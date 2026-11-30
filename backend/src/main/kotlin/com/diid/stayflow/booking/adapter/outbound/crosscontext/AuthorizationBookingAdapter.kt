package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.booking.application.command.BookingActor
import com.diid.stayflow.booking.application.port.outbound.BookingAuthorization
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.booking.application.result.BookingOperationFailureKind

/** Authorization owns scope: owner of the accommodation, or available staff of it holding the permission. */
class AuthorizationBookingAdapter(
    private val authorize: AuthorizeActionUseCase,
) : BookingAuthorization {
    override fun require(
        actor: BookingActor,
        accommodationId: String,
        permission: String,
    ) {
        val decision = decide(actor, accommodationId, permission)
        if (decision.allowed) return
        val kind =
            when (decision.failureKind) {
                "UNAUTHENTICATED" -> BookingOperationFailureKind.UNAUTHENTICATED
                "NOT_FOUND" -> BookingOperationFailureKind.NOT_FOUND
                "INVALID_INPUT" -> BookingOperationFailureKind.INVALID_INPUT
                else -> BookingOperationFailureKind.FORBIDDEN
            }
        throw BookingOperationException(
            decision.actionRequirementCode ?: "BOOKING_${kind.name}",
            kind,
            "Operation is not permitted",
            decision.actionRequirementParams,
        )
    }

    override fun allows(
        actor: BookingActor,
        accommodationId: String,
        permission: String,
    ) = decide(actor, accommodationId, permission).allowed

    private fun decide(
        actor: BookingActor,
        accommodationId: String,
        permission: String,
    ) = bookingContext {
        authorize.execute(
            AuthorizeActionQuery(
                AuthorizationActorContext(actor.type, actor.id, actor.accommodationId),
                permission,
                accommodationId,
            ),
        )
    }
}
