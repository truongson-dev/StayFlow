package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.command.ChangeStaffAccessCommand
import com.diid.stayflow.authorization.application.port.outbound.ActionChallengeResult
import com.diid.stayflow.authorization.application.port.outbound.ActionVerification
import com.diid.stayflow.authorization.application.port.outbound.ActorContextReader
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationAudit
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationAuditEvent
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationVerificationAction
import com.diid.stayflow.authorization.application.result.StaffAccessResult
import com.diid.stayflow.authorization.application.result.canonical
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.diid.stayflow.authorization.domain.model.AccessSnapshot
import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import com.diid.stayflow.authorization.domain.model.AuthorizationActorType
import com.diid.stayflow.authorization.domain.model.StaffAccess
import com.diid.stayflow.authorization.domain.model.StaffAccessAction
import com.diid.stayflow.authorization.domain.port.outbound.AccessChangeRepository
import com.diid.stayflow.authorization.domain.port.outbound.PermissionRepository
import com.diid.stayflow.authorization.domain.port.outbound.RoleTemplateRepository
import com.diid.stayflow.authorization.domain.port.outbound.StaffAccessRepository
import com.diid.stayflow.authorization.domain.service.StaffAccessPolicy
import java.time.Clock
import java.util.UUID

/** Shared transaction mechanics; each HTTP action has its own use case and service. */
class StaffAccessMutation(
    private val work: AuthorizationUnitOfWork,
    private val guard: AuthorizationGuard,
    private val actors: ActorContextReader,
    private val accesses: StaffAccessRepository,
    private val permissions: PermissionRepository,
    private val roles: RoleTemplateRepository,
    private val changes: AccessChangeRepository,
    private val verification: ActionVerification,
    private val policy: StaffAccessPolicy,
    private val clock: Clock,
    private val audit: AuthorizationAudit,
) {
    fun request(
        command: ChangeStaffAccessCommand,
        action: StaffAccessAction,
    ): ActionChallengeResult {
        validate(command)
        return work.execute {
            guard.requireActor(command.actor, true)
            val prepared = prepare(command, action, false)
            if (action ==
                StaffAccessAction.REVOKE_PERMISSIONS
            ) {
                verification.requestRevoke(command.actor, material(command, action, prepared))
            } else {
                verification.request(command.actor, material(command, action, prepared))
            }
        }
    }

    fun execute(
        command: ChangeStaffAccessCommand,
        action: StaffAccessAction,
    ): StaffAccessResult {
        validate(command)
        val result: Result<StaffAccessResult> =
            work.execute transaction@{
                guard.requireActor(command.actor, true)
                val preview = prepare(command, action, false)
                val verifiedMaterial = material(command, action, preview)
                val prepared = prepare(command, action, true)
                if (material(command, action, prepared) !=
                    verifiedMaterial
                ) {
                    throw AuthorizationFailure("STAFF_ACCESS_REVISION_CONFLICT", AuthorizationFailureKind.CONFLICT)
                }
                val (target, after) = prepared
                val (updated, history) = target.change(after, command.actor, action.name, UUID.randomUUID().toString(), clock.instant())
                accesses.save(updated, target.revision)
                changes.append(history)
                audit.record(
                    AuthorizationAuditEvent(
                        history.accommodationId,
                        "authorization." + action.name.lowercase(),
                        command.actor.type.name,
                        command.actor.id,
                        "staff",
                        history.targetStaffId,
                        history.occurredAt,
                        changes =
                            history.before.canonical().mapValues { (key, before) ->
                                mapOf(
                                    "before" to before,
                                    "after" to history.after.canonical()[key],
                                )
                            },
                        details = mapOf("revision" to history.revision),
                        deduplicationKey = "access:${history.id}",
                    ),
                )
                Result.success(updated.toResult())
            }
        return result.getOrThrow()
    }

    private fun prepare(
        command: ChangeStaffAccessCommand,
        action: StaffAccessAction,
        lock: Boolean,
    ): Pair<StaffAccess, AccessSnapshot> {
        val permission = policy.requiredPermission(action)
        // Lock property before access roots; request-time validation reads without write locks.
        guard.requireAction(command.actor, permission, command.accommodationId, false)
        if (lock) {
            guard.requirePropertyMember(command.actor, command.accommodationId, true)
            guard.requireAction(command.actor, permission, command.accommodationId, false)
        }
        val ids =
            (
                listOf(command.staffId) +
                    if (command.actor.type == AuthorizationActorType.STAFF) listOf(command.actor.id) else emptyList()
            ).distinct().sorted()
        val locked = ids.associateWith { accesses.find(it, command.accommodationId, lock) }
        val target = locked[command.staffId] ?: throw AuthorizationFailure("STAFF_ACCESS_NOT_FOUND", AuthorizationFailureKind.NOT_FOUND)
        target.requireRevision(command.expectedRevision)
        val targetActor = AuthorizationActor(AuthorizationActorType.STAFF, command.staffId, command.accommodationId)
        val targetActive = actors.find(targetActor)?.active == true
        val catalog = permissions.findAll().associateBy { it.code }
        val templates = if (action == StaffAccessAction.APPLY_ROLES) roles.findAll().associateBy { it.code } else emptyMap()
        val after =
            policy.prepareChange(
                command.actor,
                locked[command.actor.id],
                target,
                targetActive,
                action,
                command.codes,
                catalog,
                templates,
            )
        return target to after
    }

    private fun validate(command: ChangeStaffAccessCommand) {
        if (command.accommodationId.isBlank() || command.staffId.isBlank() || command.expectedRevision < 0 ||
            command.codes.any { it.isBlank() } ||
            command.codes.size > 100
        ) {
            throw AuthorizationFailure("INVALID_INPUT", AuthorizationFailureKind.INVALID_INPUT)
        }
    }

    private fun material(
        command: ChangeStaffAccessCommand,
        action: StaffAccessAction,
        prepared: Pair<StaffAccess, AccessSnapshot>,
    ): AuthorizationVerificationAction {
        val parts =
            mutableListOf(
                "authorization-v1",
                command.actor.type.name,
                command.actor.id,
                command.actor.accommodationId.orEmpty(),
                action.name,
                command.accommodationId,
                command.staffId,
                command.expectedRevision.toString(),
            )
        parts += command.codes.size.toString()
        parts += command.codes.sorted()
        for ((label, snapshot) in listOf("before" to prepared.first.snapshot, "after" to prepared.second)) {
            parts += label
            for ((key, values) in snapshot.canonical()) {
                parts += key
                parts += values.size.toString()
                parts += values
            }
        }
        return AuthorizationVerificationAction(
            "authorization.staff.${action.name.lowercase()}",
            command.staffId,
            parts.joinToString("") {
                "${it.length}:$it"
            },
        )
    }
}
