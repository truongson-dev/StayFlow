package com.diid.stayflow.notification.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadActiveGuestDeviceSessionUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.query.ReadActiveGuestDeviceSessionQuery
import com.diid.stayflow.notification.application.command.GuestWebPushActor
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushIdentity
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSessions
import com.diid.stayflow.notification.domain.exception.NotificationFailure
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind

class AuthenticationGuestWebPushIdentity(
    private val identity: ReadCurrentIdentityUseCase,
) : GuestWebPushIdentity {
    override fun current(): GuestWebPushActor {
        val caller = identity.execute()
        if (caller?.type != "GUEST" || caller.sessionId == null || caller.accommodationId == null) {
            throw NotificationFailure(
                "NOTIFICATION_UNAUTHENTICATED",
                NotificationFailureKind.UNAUTHENTICATED,
                "Guest device session is required",
            )
        }
        return GuestWebPushActor(caller.sessionId, caller.accommodationId, caller.id)
    }
}

class AuthenticationGuestWebPushSessions(
    private val sessions: ReadActiveGuestDeviceSessionUseCase,
) : GuestWebPushSessions {
    override fun active(actor: GuestWebPushActor): Boolean =
        sessions.execute(ReadActiveGuestDeviceSessionQuery(actor.sessionId, actor.accommodationId, actor.reservationId))
}
