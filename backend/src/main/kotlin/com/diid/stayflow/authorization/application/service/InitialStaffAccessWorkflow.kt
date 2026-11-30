package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.command.InitializeStaffAccessCommand
import com.diid.stayflow.authorization.application.port.outbound.ActorContextReader
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.port.outbound.CurrentActorReader
import com.diid.stayflow.authorization.application.query.PreviewInitialStaffAccessQuery
import com.diid.stayflow.authorization.application.result.InitialStaffAccessResult
import com.diid.stayflow.authorization.application.result.StaffAccessResult
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.diid.stayflow.authorization.domain.model.AccessSnapshot
import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import com.diid.stayflow.authorization.domain.model.AuthorizationActorType
import com.diid.stayflow.authorization.domain.model.StaffAccess
import com.diid.stayflow.authorization.domain.port.outbound.AccessChangeRepository
import com.diid.stayflow.authorization.domain.port.outbound.PermissionRepository
import com.diid.stayflow.authorization.domain.port.outbound.RoleTemplateRepository
import com.diid.stayflow.authorization.domain.port.outbound.StaffAccessRepository
import com.diid.stayflow.authorization.domain.service.InitialStaffAccessPolicy
import java.time.Clock
import java.util.UUID

/** Internal creation boundary. The caller owns manager action-proof consumption in the same REQUIRED transaction. */
class InitialStaffAccessWorkflow(
    private val work: AuthorizationUnitOfWork,
    private val current: CurrentActorReader,
    private val guard: AuthorizationGuard,
    private val actors: ActorContextReader,
    private val accesses: StaffAccessRepository,
    private val permissions: PermissionRepository,
    private val roles: RoleTemplateRepository,
    private val changes: AccessChangeRepository,
    private val policy: InitialStaffAccessPolicy,
    private val clock: Clock,
) {
    fun preview(query: PreviewInitialStaffAccessQuery): InitialStaffAccessResult =
        work.execute {
            validate(query.accommodationId, query.roleCode)
            val actor = current.requireCurrent()
            val snapshot = prepare(actor, query.accommodationId, query.roleCode, false)
            InitialStaffAccessResult(snapshot.roleCodes, snapshot.permissionCodes, material(snapshot))
        }

    fun initialize(command: InitializeStaffAccessCommand): StaffAccessResult =
        work.execute {
            validate(command.accommodationId, command.roleCode)
            if (command.staffId.isBlank() || command.expectedSnapshot.isBlank()) {
                throw AuthorizationFailure("INVALID_INPUT", AuthorizationFailureKind.INVALID_INPUT)
            }
            val actor = current.requireCurrent()
            guard.requireActor(actor, true)
            val target = actors.find(AuthorizationActor(AuthorizationActorType.STAFF, command.staffId, command.accommodationId))
            if (target?.active != true) throw AuthorizationFailure("STAFF_UNAVAILABLE", AuthorizationFailureKind.CONFLICT)
            val snapshot = prepare(actor, command.accommodationId, command.roleCode, true)
            if (material(snapshot) != command.expectedSnapshot) {
                throw AuthorizationFailure("STAFF_ACCESS_TEMPLATE_CONFLICT", AuthorizationFailureKind.CONFLICT)
            }
            if (accesses.find(command.staffId, command.accommodationId) != null) {
                throw AuthorizationFailure("STAFF_ACCESS_ALREADY_EXISTS", AuthorizationFailureKind.CONFLICT)
            }
            val now = clock.instant()
            val (access, history) =
                StaffAccess.initialize(
                    command.staffId,
                    command.accommodationId,
                    snapshot,
                    actor,
                    UUID.randomUUID().toString(),
                    now,
                )
            accesses.create(access)
            changes.append(history)
            access.toResult()
        }

    private fun prepare(
        actor: AuthorizationActor,
        scope: String,
        role: String,
        lock: Boolean,
    ): AccessSnapshot {
        guard.requireAction(actor, "staff.account.create", scope, lock)
        val actorAccess = if (actor.type == AuthorizationActorType.STAFF) accesses.find(actor.id, scope, lock) else null
        return policy.prepare(actor, actorAccess, role, roles.findAll(), permissions.findAll())
    }

    private fun validate(
        scope: String,
        role: String,
    ) {
        if (scope.isBlank() || role.isBlank()) throw AuthorizationFailure("INVALID_INPUT", AuthorizationFailureKind.INVALID_INPUT)
    }

    private fun material(snapshot: AccessSnapshot): String =
        (
            listOf("initial-staff-access-v1", snapshot.roleCodes.size.toString()) + snapshot.roleCodes.sorted() +
                listOf(snapshot.permissionCodes.size.toString()) + snapshot.permissionCodes.sorted()
        ).joinToString("") { "${it.length}:$it" }
}
