package com.diid.stayflow.guest.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.AuthenticateAccessUseCase
import com.diid.stayflow.authentication.application.query.AuthenticateAccessQuery
import com.diid.stayflow.guest.application.command.GuestActor
import com.diid.stayflow.guest.application.port.outbound.GuestStreamIdentity
import com.diid.stayflow.guest.domain.exception.GuestFailure
import com.diid.stayflow.guest.domain.exception.GuestFailureKind

class AuthenticationGuestStreamAdapter(
    private val authenticate: AuthenticateAccessUseCase,
) : GuestStreamIdentity {
    override fun authenticate(token: String): GuestActor =
        try {
            authenticate.execute(AuthenticateAccessQuery(token)).let { GuestActor(it.type, it.id, it.accommodationId) }
        } catch (_: RuntimeException) {
            throw GuestFailure("GUEST_UNAUTHENTICATED", GuestFailureKind.UNAUTHENTICATED, "Authentication is required")
        }
}
