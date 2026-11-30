package com.diid.stayflow.guest.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.guest.application.command.GuestActor
import com.diid.stayflow.guest.application.port.outbound.GuestAuthorization
import com.diid.stayflow.guest.domain.exception.GuestFailure
import com.diid.stayflow.guest.domain.exception.GuestFailureKind

/** Authorization owns permission grants, Owner ownership and Staff accommodation scope. */
class AuthorizationGuestAdapter(
    private val authorize: AuthorizeActionUseCase,
) : GuestAuthorization {
    override fun require(
        actor: GuestActor,
        accommodationId: String,
        permission: String,
    ) {
        val decision =
            authorize.execute(
                AuthorizeActionQuery(
                    AuthorizationActorContext(actor.type, actor.id, actor.accommodationId),
                    permission,
                    accommodationId,
                    false,
                ),
            )
        if (decision.allowed) return
        val kind =
            when (decision.failureKind) {
                "UNAUTHENTICATED" -> GuestFailureKind.UNAUTHENTICATED
                "NOT_FOUND" -> GuestFailureKind.NOT_FOUND
                "UNAVAILABLE" -> GuestFailureKind.UNAVAILABLE
                else -> GuestFailureKind.FORBIDDEN
            }
        throw GuestFailure(
            decision.actionRequirementCode ?: "GUEST_${kind.name}",
            kind,
            "Operation is not permitted",
            decision.actionRequirementParams,
        )
    }
}
