package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.InitializeAgencyMembershipAccessUseCase
import com.diid.stayflow.authorization.application.result.InitialAgencyMembershipAccessException
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.diid.stayflow.authorization.domain.model.AdminAccessChange
import com.diid.stayflow.authorization.domain.model.AdminActor
import com.diid.stayflow.authorization.domain.model.AdminActorType
import java.util.UUID

/** A new employment scope starts with its chosen preset, never the former organization's custom grants. */
class InitializeAgencyMembershipAccessService(
    private val flow: AdminAccessWorkflow,
) : InitializeAgencyMembershipAccessUseCase {
    override fun requirePreset(
        administratorId: String,
        role: String,
    ) = boundary { checkPreset(administratorId, role) }

    override fun execute(
        administratorId: String,
        accountId: String,
    ) = boundary { applyMembership(administratorId, accountId) }

    private fun boundary(action: () -> Unit) {
        try {
            action()
        } catch (failure: AuthorizationFailure) {
            throw InitialAgencyMembershipAccessException(failure.code, failure.kind.name)
        }
    }

    private fun checkPreset(
        administratorId: String,
        role: String,
    ) {
        flow.work.execute {
            val source = flow.actor(AdminActor(AdminActorType.AGENCY, administratorId))
            val context = flow.identity.find(source.actor)
            if (context?.agencyAdministrator != true) throw AuthorizationFailure("PERMISSION_DENIED")
            val template =
                flow.repository.template("AGENCY_" + role)?.takeIf { it.active }
                    ?: throw AuthorizationFailure("INVALID_TEMPLATE", AuthorizationFailureKind.CONFLICT)
            flow.policy.change(source, source, "APPLY_TEMPLATE", template.permissionCodes, flow.repository.catalog())
        }
    }

    private fun applyMembership(
        administratorId: String,
        accountId: String,
    ) {
        flow.work.execute {
            val source = flow.actor(AdminActor(AdminActorType.AGENCY, administratorId))
            val target = flow.actor(AdminActor(AdminActorType.AGENCY, accountId))
            val locked = listOf(source.accountId, target.accountId).distinct().sorted().associateWith { flow.repository.find(it, true)!! }
            val actor = locked.getValue(source.accountId)
            val before = locked.getValue(target.accountId)
            flow.requireTargetScope(actor, before, changing = true)
            val context = flow.identity.find(before.actor) ?: throw AuthorizationFailure("ACTOR_UNAVAILABLE")
            val template =
                flow.repository.template("AGENCY_" + context.agencyRole, true)?.takeIf { it.active }
                    ?: throw AuthorizationFailure("INVALID_TEMPLATE", AuthorizationFailureKind.CONFLICT)
            val codes = flow.policy.change(actor, before, "APPLY_TEMPLATE", template.permissionCodes, flow.repository.catalog())
            val after = before.change(codes, before.revision, flow.clock.instant())
            flow.repository.save(after, before.revision)
            flow.repository.append(
                AdminAccessChange(
                    UUID.randomUUID().toString(),
                    actor.accountId,
                    before.accountId,
                    "APPLY_TEMPLATE",
                    before.permissionCodes,
                    after.permissionCodes,
                    after.revision,
                    after.updatedAt,
                ),
            )
        }
    }
}
