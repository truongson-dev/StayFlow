package com.diid.stayflow.staff.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.query.ReadActorContextQuery
import com.diid.stayflow.authentication.application.result.LockLoginIdentitiesResult
import com.diid.stayflow.staff.application.port.outbound.StaffActor
import com.diid.stayflow.staff.application.port.outbound.StaffIdentity
import com.diid.stayflow.staff.domain.exception.StaffFailure
import com.diid.stayflow.staff.domain.exception.StaffFailureKind
import com.diid.stayflow.staff.domain.exception.conflict
import com.diid.stayflow.staff.domain.exception.forbidden

class AuthenticationStaffIdentityAdapter(
    private val current: ReadCurrentIdentityUseCase,
    private val contexts: ReadActorContextUseCase,
    private val locks: com.diid.stayflow.authentication.application.port.inbound.LockLoginIdentitiesUseCase,
) : StaffIdentity {
    override fun current(): StaffActor {
        val actor =
            current.execute() ?: throw StaffFailure("AUTHENTICATION_REQUIRED", StaffFailureKind.UNAUTHENTICATED, "Authentication required")
        if (actor.type !in setOf("OWNER", "STAFF") || actor.id.isBlank() ||
            (actor.type == "STAFF" && actor.accommodationId.isNullOrBlank())
        ) {
            forbidden()
        }
        return StaffActor(actor.type, actor.id, actor.accommodationId)
    }

    override fun prepareLocks(
        actors: List<StaffActor>,
        emails: List<String>,
    ) {
        val result =
            locks.execute(
                com.diid.stayflow.authentication.application.command.LockLoginIdentitiesCommand(
                    actors.map { ReadActorContextQuery(it.type, it.id, it.accommodationId) },
                    emails,
                ),
            )
        if (result == LockLoginIdentitiesResult.STATE_CHANGED) {
            conflict("Login identity changed; reload before editing")
        }
    }

    override fun lock(actor: StaffActor): Boolean =
        contexts.execute(ReadActorContextQuery(actor.type, actor.id, actor.accommodationId, true))?.active == true
}
