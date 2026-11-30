package com.diid.stayflow.audit.adapter.outbound.crosscontext

import com.diid.stayflow.audit.application.port.outbound.AuditActorNames
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.query.ReadActorContextQuery

class AuthenticationAuditActorNames(
    private val actors: ReadActorContextUseCase,
) : AuditActorNames {
    override fun name(
        accommodationId: String,
        actorType: String,
        actorId: String?,
    ): String? {
        if (actorId == null || actorType !in setOf("STAFF", "OWNER")) return null
        return actors.execute(ReadActorContextQuery(actorType, actorId, if (actorType == "STAFF") accommodationId else null))?.name
    }
}
