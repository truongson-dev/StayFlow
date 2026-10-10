package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.booking.application.port.outbound.ReservationAuthorization
import com.diid.stayflow.booking.application.port.outbound.ReservationCapability
import com.diid.stayflow.booking.domain.exception.ReservationFailure
import com.diid.stayflow.booking.domain.exception.ReservationFailureKind
import com.diid.stayflow.booking.domain.model.ReservationActor
import com.diid.stayflow.booking.domain.model.ReservationActorKind

class AuthorizationCapabilityAdapter(
    private val authorize: AuthorizeActionUseCase,
) : ReservationAuthorization {
    override fun requireCapability(
        actor: ReservationActor,
        accommodationId: String,
        capability: ReservationCapability,
        lock: Boolean,
    ) {
        val actorType =
            when (actor.kind) {
                ReservationActorKind.OWNER -> "OWNER"
                ReservationActorKind.STAFF -> "STAFF"
                ReservationActorKind.GUEST -> "GUEST"
            }
        val code =
            when (capability) {
                ReservationCapability.READ -> "reservation.reservation.read"
                ReservationCapability.UPDATE_EXPIRY -> "reservation.reservation.update"
                ReservationCapability.GENERATE_QR -> "reservation.qr.generate"
            }
        val decision =
            authorize.execute(
                AuthorizeActionQuery(AuthorizationActorContext(actorType, actor.id, actor.accommodationId), code, accommodationId, lock),
            )
        if (!decision.allowed) {
            val kind =
                when (decision.failureKind) {
                    "UNAUTHENTICATED" -> ReservationFailureKind.UNAUTHENTICATED
                    "NOT_FOUND" -> ReservationFailureKind.NOT_FOUND
                    "INVALID_INPUT" -> ReservationFailureKind.INVALID_INPUT
                    "CONFLICT" -> ReservationFailureKind.CONFLICT
                    else -> ReservationFailureKind.FORBIDDEN
                }
            throw ReservationFailure(
                decision.actionRequirementCode ?: "RESERVATION_${kind.name}",
                kind,
                "Operation is not permitted",
                decision.actionRequirementParams,
            )
        }
    }
}
