package com.diid.stayflow.notification.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.AuthenticateAccessUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.query.AuthenticateAccessQuery
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.notification.application.command.NotificationActorInput
import com.diid.stayflow.notification.application.port.outbound.NotificationIdentity
import com.diid.stayflow.notification.domain.exception.NotificationFailure
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind

class AuthenticationNotificationIdentityAdapter(
    private val currentIdentity: ReadCurrentIdentityUseCase,
    private val authenticateAccess: AuthenticateAccessUseCase,
) : NotificationIdentity {
    override fun current() =
        map(
            currentIdentity.execute()
                ?: throw NotificationFailure(
                    "NOTIFICATION_UNAUTHENTICATED",
                    NotificationFailureKind.UNAUTHENTICATED,
                    "Authentication is required",
                ),
        )

    override fun viaAdminNetwork() = currentIdentity.execute()?.viaAdminNetwork == true

    override fun authenticate(
        token: String,
        viaAdminNetwork: Boolean,
    ): NotificationActorInput =
        try {
            map(authenticateAccess.execute(AuthenticateAccessQuery(token, viaAdminNetwork)))
        } catch (_: RuntimeException) {
            throw NotificationFailure("NOTIFICATION_UNAUTHENTICATED", NotificationFailureKind.UNAUTHENTICATED, "Authentication is required")
        }

    private fun map(identity: AuthenticatedIdentityResult) = NotificationActorInput(identity.type, identity.id, identity.accommodationId)
}
