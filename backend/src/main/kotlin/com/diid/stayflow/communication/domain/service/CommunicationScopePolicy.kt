package com.diid.stayflow.communication.domain.service

import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.model.CommunicationActorKind
import java.time.Instant

class CommunicationScopePolicy {
    fun canWork(
        roles: Set<String>,
        startedAt: Instant?,
        expectedEndAt: Instant?,
        endedAt: Instant?,
        now: Instant,
    ): Boolean =
        "manager" in roles ||
            (startedAt != null && expectedEndAt != null && endedAt == null && !startedAt.isAfter(now) && expectedEndAt.isAfter(now))

    fun require(
        actor: CommunicationActor,
        accommodationId: String,
        ownerId: String,
        propertyActive: Boolean,
        identityActive: Boolean,
        guestValid: Boolean,
        staffCanWork: Boolean,
    ) {
        communicationRequire(propertyActive, CommunicationFailureKind.FORBIDDEN, "Accommodation is unavailable")
        communicationRequire(identityActive, CommunicationFailureKind.UNAUTHENTICATED, "Identity is unavailable")
        communicationRequire(
            when (actor.kind) {
                CommunicationActorKind.OWNER -> actor.id == ownerId && actor.accommodationId == null
                CommunicationActorKind.STAFF -> actor.accommodationId == accommodationId
                CommunicationActorKind.GUEST -> actor.accommodationId == accommodationId && guestValid
            },
            CommunicationFailureKind.FORBIDDEN,
            "Actor cannot access this accommodation",
        )
        communicationRequire(
            actor.kind != CommunicationActorKind.STAFF || staffCanWork,
            CommunicationFailureKind.FORBIDDEN,
            "An active work shift is required",
            "WORK_SHIFT_REQUIRED",
        )
    }
}
