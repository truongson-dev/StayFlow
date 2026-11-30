package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationIdentity
import com.diid.stayflow.booking.application.result.ReservationOperationException
import com.diid.stayflow.booking.application.result.ReservationOperationFailureKind
import com.diid.stayflow.booking.domain.model.ReservationActor
import com.diid.stayflow.booking.domain.model.ReservationActorKind

class AuthenticationIdentityAdapter(
    private val identities: ReadCurrentIdentityUseCase,
) : ReservationIdentity {
    override fun current(): ReservationActor {
        val identity = identities.execute() ?: unavailable()
        val kind =
            when (identity.type) {
                "OWNER" -> ReservationActorKind.OWNER
                "STAFF" -> ReservationActorKind.STAFF
                "GUEST" -> ReservationActorKind.GUEST
                else -> unavailable()
            }
        if (identity.id.isBlank()) unavailable()
        if (kind == ReservationActorKind.OWNER && identity.accommodationId != null) unavailable()
        if (kind != ReservationActorKind.OWNER && identity.accommodationId.isNullOrBlank()) unavailable()
        return ReservationActor(kind, identity.id, identity.accommodationId)
    }

    private fun unavailable(): Nothing =
        throw ReservationOperationException(
            "RESERVATION_AUTHENTICATION_REQUIRED",
            ReservationOperationFailureKind.UNAUTHENTICATED,
            "Authentication is required",
        )
}
