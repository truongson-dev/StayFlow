package com.diid.stayflow.guest.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.guest.application.command.GuestActor
import com.diid.stayflow.guest.application.port.outbound.GuestCurrentActor
import com.diid.stayflow.guest.domain.exception.GuestFailure
import com.diid.stayflow.guest.domain.exception.GuestFailureKind

class AuthenticationGuestActorAdapter(
    private val identities: ReadCurrentIdentityUseCase,
) : GuestCurrentActor {
    override fun current(): GuestActor {
        val identity =
            identities.execute()
                ?: throw GuestFailure("GUEST_UNAUTHENTICATED", GuestFailureKind.UNAUTHENTICATED, "Authentication is required")
        return GuestActor(identity.type, identity.id, identity.accommodationId)
    }
}
