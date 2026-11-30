package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.port.outbound.CommunicationActorContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationAuthorization
import com.diid.stayflow.communication.application.port.outbound.CommunicationCapabilities
import com.diid.stayflow.communication.application.port.outbound.CommunicationProperty
import com.diid.stayflow.communication.application.port.outbound.CommunicationReservation
import com.diid.stayflow.communication.application.port.outbound.CommunicationRoles
import com.diid.stayflow.communication.application.port.outbound.CommunicationStaff
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.model.CommunicationActorKind
import com.diid.stayflow.communication.domain.service.CommunicationScopePolicy
import java.time.Clock

class CommunicationAuthorizationService(
    private val actors: CommunicationActorContext,
    private val properties: CommunicationProperty,
    private val reservations: CommunicationReservation,
    private val staff: CommunicationStaff,
    private val capabilities: CommunicationCapabilities,
    private val roles: CommunicationRoles,
    private val clock: Clock,
    private val subscription: com.diid.stayflow.communication.application.port.outbound.CommunicationSubscription,
    private val policy: CommunicationScopePolicy = CommunicationScopePolicy(),
) : CommunicationAuthorization {
    override fun validate(
        actor: CommunicationActor,
        accommodationId: String,
    ) {
        val property =
            properties.read(accommodationId)
                ?: throw CommunicationFailure("COMMUNICATION_NOT_FOUND", CommunicationFailureKind.NOT_FOUND, "Accommodation was not found")
        val guest = if (actor.kind == CommunicationActorKind.GUEST) reservations.read(actor.id) else null
        // An unexpired stay proves who the guest is; its room decides whether this accommodation is in scope.
        val guestActive = guest != null && guest.expiresAt.isAfter(clock.instant())
        val guestValid = guest != null && guestActive && properties.roomActiveIn(guest.roomId, accommodationId)
        val staffContext = if (actor.kind == CommunicationActorKind.STAFF) staff.read(actor.id, accommodationId) else null
        policy.require(
            actor,
            accommodationId,
            property.ownerId,
            property.active,
            if (actor.kind == CommunicationActorKind.GUEST) guestActive else actors.active(actor),
            guestValid,
            policy.canWork(
                if (actor.kind ==
                    CommunicationActorKind.STAFF
                ) {
                    roles.read(actor.id, accommodationId)
                } else {
                    emptySet()
                },
                staffContext?.startedAt,
                staffContext?.expectedEndAt,
                staffContext?.endedAt,
                clock.instant(),
            ),
        )
        subscription.requireAssigned(accommodationId)
    }

    override fun requireCapability(
        actor: CommunicationActor,
        accommodationId: String,
        capability: String,
        lock: Boolean,
    ) = capabilities.require(actor, accommodationId, capability, lock)
}
