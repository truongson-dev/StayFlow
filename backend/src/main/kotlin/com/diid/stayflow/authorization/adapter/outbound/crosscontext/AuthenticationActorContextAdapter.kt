package com.diid.stayflow.authorization.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.query.ReadActorContextQuery
import com.diid.stayflow.authorization.application.port.outbound.ActorContext
import com.diid.stayflow.authorization.application.port.outbound.ActorContextReader
import com.diid.stayflow.authorization.domain.model.AuthorizationActor

class AuthenticationActorContextAdapter(
    private val reader: ReadActorContextUseCase,
) : ActorContextReader {
    override fun find(
        actor: AuthorizationActor,
        lock: Boolean,
    ): ActorContext? =
        reader.execute(ReadActorContextQuery(actor.type.name, actor.id, actor.accommodationId, lock))?.let {
            ActorContext(actor, it.active)
        }
}
