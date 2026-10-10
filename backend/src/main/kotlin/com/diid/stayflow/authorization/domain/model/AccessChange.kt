package com.diid.stayflow.authorization.domain.model

import java.time.Instant

/**
 * Who history names for an access change. Wider than the gate's [AuthorizationActorType]: SYSTEM is a release migration,
 * which history must tell apart from people and which, being absent from the gate's type, can never ask for anything.
 */
enum class AccessChangeActorType {
    OWNER,
    STAFF,
    GUEST,
    SYSTEM,
}

data class AccessChangeActor(
    val type: AccessChangeActorType,
    val id: String,
) {
    companion object {
        fun of(actor: AuthorizationActor) =
            AccessChangeActor(
                when (actor.type) {
                    AuthorizationActorType.OWNER -> AccessChangeActorType.OWNER
                    AuthorizationActorType.STAFF -> AccessChangeActorType.STAFF
                    AuthorizationActorType.GUEST -> AccessChangeActorType.GUEST
                },
                actor.id,
            )
    }
}

data class AccessChange(
    val id: String,
    val accommodationId: String,
    val targetStaffId: String,
    val actor: AccessChangeActor,
    val action: String,
    val before: AccessSnapshot,
    val after: AccessSnapshot,
    val revision: Long,
    val occurredAt: Instant,
)
