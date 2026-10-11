package com.diid.stayflow.authorization.application.port.outbound

import com.diid.stayflow.authorization.domain.model.AuthorizationActor

data class ActorContext(
    val actor: AuthorizationActor,
    val active: Boolean,
)

interface ActorContextReader {
    fun find(
        actor: AuthorizationActor,
        lock: Boolean = false,
    ): ActorContext?
}
