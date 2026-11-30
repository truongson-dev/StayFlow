package com.diid.stayflow.authorization.domain.service

import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.diid.stayflow.authorization.domain.model.AccessSnapshot
import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import com.diid.stayflow.authorization.domain.model.AuthorizationActorType
import com.diid.stayflow.authorization.domain.model.Permission
import com.diid.stayflow.authorization.domain.model.RoleTemplate
import com.diid.stayflow.authorization.domain.model.StaffAccess

/** Creation copies one active template; granting delegated authority is a separate tenant administrator action. */
class InitialStaffAccessPolicy(
    private val effective: EffectiveAccessPolicy = EffectiveAccessPolicy(),
) {
    fun prepare(
        actor: AuthorizationActor,
        actorAccess: StaffAccess?,
        roleCode: String,
        templates: Collection<RoleTemplate>,
        permissions: Collection<Permission>,
    ): AccessSnapshot {
        val role =
            templates.singleOrNull { it.code == roleCode && it.active }
                ?: throw AuthorizationFailure("INVALID_ROLE_TEMPLATE", AuthorizationFailureKind.INVALID_INPUT)
        StaffAccessPolicy(effective).requireAssignable(role.permissionCodes, permissions.associateBy { it.code })
        if (!AuthorizationPolicy().isTenantAdministrator(actor, actorAccess)) {
            if (roleCode == "manager") throw AuthorizationFailure("DELEGATION_SCOPE_EXCEEDED")
            val access =
                actorAccess?.let { effective.staff(it.snapshot, permissions) }
                    ?: throw AuthorizationFailure("STAFF_ACCESS_MISSING")
            if (actor.type != AuthorizationActorType.STAFF || "staff.account.create" !in access.permissionCodes) {
                throw AuthorizationFailure("PERMISSION_DENIED")
            }
            if (!access.delegatablePermissionCodes.containsAll(role.permissionCodes)) {
                throw AuthorizationFailure("DELEGATION_SCOPE_EXCEEDED")
            }
        }
        return AccessSnapshot(setOf(role.code), role.permissionCodes.toSet(), emptySet())
    }
}
