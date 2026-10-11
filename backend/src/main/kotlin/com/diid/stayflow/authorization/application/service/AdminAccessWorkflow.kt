package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.command.ChangeAdminAccessCommand
import com.diid.stayflow.authorization.application.port.outbound.AdminIdentity
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.result.AdminAccountAccessResult
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.diid.stayflow.authorization.domain.model.AdminAccess
import com.diid.stayflow.authorization.domain.model.AdminAccessChange
import com.diid.stayflow.authorization.domain.model.AdminActor
import com.diid.stayflow.authorization.domain.port.outbound.AdminAccessRepository
import com.diid.stayflow.authorization.domain.service.AdminAccessPolicy
import java.time.Clock
import java.util.UUID

class AdminAccessWorkflow(
    val repository: AdminAccessRepository,
    val identity: AdminIdentity,
    val work: AuthorizationUnitOfWork,
    val policy: AdminAccessPolicy,
    val clock: Clock,
) {
    fun actor(
        actor: AdminActor = identity.current(),
        lock: Boolean = false,
    ): AdminAccess {
        val context = identity.find(actor, lock)
        if (context?.active != true) {
            throw AuthorizationFailure("ACTOR_UNAVAILABLE", AuthorizationFailureKind.UNAUTHENTICATED)
        }
        // Templates are copied once; role labels never override subsequent individual grants.
        repository.find(actor, lock)?.let { return it }
        val templateCode =
            when (context.agencyRole) {
                "ADMINISTRATOR" -> "AGENCY_ADMINISTRATOR"
                "CONSULTANT" -> "AGENCY_CONSULTANT"
                "CUSTOMER_CARE" -> "AGENCY_CUSTOMER_CARE"
                else -> "AGENCY_STANDARD"
            }
        if (actor.type == com.diid.stayflow.authorization.domain.model.AdminActorType.AGENCY &&
            repository.template(templateCode)?.active != true
        ) {
            throw AuthorizationFailure("INVALID_TEMPLATE", AuthorizationFailureKind.CONFLICT)
        }
        return repository.initialize(actor, clock.instant(), templateCode)
    }

    fun require(
        code: String,
        lock: Boolean = false,
    ): AdminAccess = actor(lock = lock).also { policy.require(it, code, repository.catalog()) }

    /** Platform grants never authorize an Agency to reach another organization. */
    fun requireTargetScope(
        source: AdminAccess,
        target: AdminAccess,
        changing: Boolean = false,
    ) {
        if (source.actor.type == com.diid.stayflow.authorization.domain.model.AdminActorType.ADMIN) return
        val actor = identity.find(source.actor) ?: throw AuthorizationFailure("PERMISSION_DENIED")
        val recipient = identity.find(target.actor) ?: throw AuthorizationFailure("PERMISSION_DENIED")
        if (!actor.active || actor.agencyOrganizationId == null || actor.agencyOrganizationId != recipient.agencyOrganizationId ||
            (source.accountId != target.accountId && !actor.agencyAdministrator) || (changing && !actor.agencyAdministrator)
        ) {
            throw AuthorizationFailure("PERMISSION_DENIED")
        }
    }

    fun result(access: AdminAccess): AdminAccountAccessResult {
        val context = identity.find(access.actor)
        return AdminAccountAccessResult(
            access.accountId,
            access.actor.id,
            access.actor.type.name,
            context?.email,
            context?.active == true,
            access.revision,
            policy.effective(access, repository.catalog()),
            context?.name,
        )
    }

    fun change(
        command: ChangeAdminAccessCommand,
        action: String,
    ): AdminAccountAccessResult =
        work.execute {
            if (command.expectedRevision < 0 ||
                command.accountId.isBlank()
            ) {
                throw AuthorizationFailure("INVALID_INPUT", AuthorizationFailureKind.INVALID_INPUT)
            }
            val current = identity.current()
            val targetRead =
                repository.find(command.accountId)
                    ?: throw AuthorizationFailure("ADMIN_ACCOUNT_NOT_FOUND", AuthorizationFailureKind.NOT_FOUND)
            // Prepare before actor() can initialize access rows, as well as before organization/profile locks.
            identity.prepareLocks(listOf(current, targetRead.actor))
            val source = actor(current)
            requireTargetScope(source, targetRead, changing = true)
            listOf(current, targetRead.actor).distinct().sortedBy { it.type.name + ":" + it.id }.forEach {
                if (identity.find(it, true)?.active !=
                    true
                ) {
                    throw AuthorizationFailure("ACTOR_UNAVAILABLE", AuthorizationFailureKind.CONFLICT)
                }
            }
            val locked = listOf(source.accountId, targetRead.accountId).distinct().sorted().associateWith { repository.find(it, true)!! }
            val acting = locked.getValue(source.accountId)
            val target = locked.getValue(targetRead.accountId)
            requireTargetScope(acting, target, changing = true)
            val codes =
                if (action == "APPLY_TEMPLATE") {
                    val template =
                        command.templateCode?.let { repository.template(it, true) }?.takeIf { it.active }
                            ?: throw AuthorizationFailure("INVALID_TEMPLATE", AuthorizationFailureKind.INVALID_INPUT)
                    template.permissionCodes
                } else {
                    command.permissionCodes
                }
            if (action !in setOf("APPLY_TEMPLATE", "REPLACE") &&
                codes.isEmpty()
            ) {
                throw AuthorizationFailure("INVALID_INPUT", AuthorizationFailureKind.INVALID_INPUT)
            }
            val after =
                target.change(
                    policy.change(acting, target, action, codes, repository.catalog()),
                    command.expectedRevision,
                    clock.instant(),
                )
            repository.save(after, target.revision)
            repository.append(
                AdminAccessChange(
                    UUID.randomUUID().toString(),
                    acting.accountId,
                    target.accountId,
                    action,
                    target.permissionCodes,
                    after.permissionCodes,
                    after.revision,
                    after.updatedAt,
                ),
            )
            result(after)
        }
}
