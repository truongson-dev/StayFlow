package com.diid.stayflow.authorization.adapter.outbound.crosscontext
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.query.ReadActorContextQuery
import com.diid.stayflow.authentication.application.result.LockLoginIdentitiesResult
import com.diid.stayflow.authorization.application.port.outbound.AdminIdentity
import com.diid.stayflow.authorization.application.port.outbound.AdminIdentityContext
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.diid.stayflow.authorization.domain.model.AdminActor
import com.diid.stayflow.authorization.domain.model.AdminActorType

class AuthenticationAdminIdentityAdapter(
    private val current: ReadCurrentIdentityUseCase,
    private val accounts: ReadActorContextUseCase,
    private val locks: com.diid.stayflow.authentication.application.port.inbound.LockLoginIdentitiesUseCase,
    private val members: com.diid.stayflow.agency.application.port.inbound.ReadAgencyMemberContextUseCase,
) : AdminIdentity {
    override fun prepareLocks(actors: List<AdminActor>) {
        // Admin credentials are separate; preserve Admin-before-person ordering used by password-reset administration.
        actors.filter { it.type == AdminActorType.ADMIN }.distinct().sortedBy { it.id }.forEach {
            accounts.execute(ReadActorContextQuery(it.type.name, it.id, null, true))
        }
        val result =
            locks.execute(
                com.diid.stayflow.authentication.application.command.LockLoginIdentitiesCommand(
                    actors.filter { it.type == AdminActorType.AGENCY }.map { ReadActorContextQuery(it.type.name, it.id, null) },
                ),
            )
        if (result == LockLoginIdentitiesResult.STATE_CHANGED) {
            throw AuthorizationFailure("AUTHORIZATION_CONFLICT", AuthorizationFailureKind.CONFLICT)
        }
    }

    override fun current(): AdminActor {
        val actor = current.execute() ?: throw AuthorizationFailure("AUTHENTICATION_REQUIRED", AuthorizationFailureKind.UNAUTHENTICATED)
        val type = AdminActorType.entries.firstOrNull { it.name == actor.type } ?: throw AuthorizationFailure("PERMISSION_DENIED")
        if (actor.accommodationId != null) throw AuthorizationFailure("PERMISSION_DENIED")
        return AdminActor(type, actor.id)
    }

    override fun find(
        actor: AdminActor,
        lock: Boolean,
    ) = accounts.execute(ReadActorContextQuery(actor.type.name, actor.id, null, lock))?.let {
        val member = if (actor.type == AdminActorType.AGENCY) members.execute(actor.id) else null
        AdminIdentityContext(
            it.email,
            it.active && (actor.type != AdminActorType.AGENCY || member?.active == true),
            it.name,
            member?.organizationId,
            member?.administrator == true,
            member?.memberAccountIds ?: emptySet(),
            member?.role,
        )
    }
}
