package com.diid.stayflow.authorization.domain.service

import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.diid.stayflow.authorization.domain.model.AccessSnapshot
import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import com.diid.stayflow.authorization.domain.model.AuthorizationActorType
import com.diid.stayflow.authorization.domain.model.Permission
import com.diid.stayflow.authorization.domain.model.RoleTemplate
import com.diid.stayflow.authorization.domain.model.StaffAccess
import com.diid.stayflow.authorization.domain.model.StaffAccessAction

class StaffAccessPolicy(
    private val effective: EffectiveAccessPolicy = EffectiveAccessPolicy(),
) {
    fun requiredPermission(action: StaffAccessAction): String =
        when (action) {
            StaffAccessAction.SET_DELEGATIONS -> "authorization.delegation.update"
            else -> "authorization.staff_access.update"
        }

    fun prepareChange(
        actor: AuthorizationActor,
        actorAccess: StaffAccess?,
        target: StaffAccess,
        targetActive: Boolean,
        action: StaffAccessAction,
        codes: Set<String>,
        permissions: Map<String, Permission>,
        templates: Map<String, RoleTemplate>,
    ): AccessSnapshot {
        if (action in setOf(StaffAccessAction.GRANT_PERMISSIONS, StaffAccessAction.REVOKE_PERMISSIONS) && codes.isEmpty()) {
            throw AuthorizationFailure("INVALID_INPUT", AuthorizationFailureKind.INVALID_INPUT)
        }
        if (!targetActive) throw AuthorizationFailure("STAFF_UNAVAILABLE", AuthorizationFailureKind.CONFLICT)
        val after =
            when (action) {
                StaffAccessAction.GRANT_PERMISSIONS -> {
                    AccessSnapshot(
                        target.snapshot.roleCodes,
                        target.snapshot.permissionCodes + codes,
                        target.snapshot.delegatablePermissionCodes,
                    )
                }

                StaffAccessAction.REVOKE_PERMISSIONS -> {
                    AccessSnapshot(
                        target.snapshot.roleCodes,
                        target.snapshot.permissionCodes - codes,
                        target.snapshot.delegatablePermissionCodes,
                    )
                }

                StaffAccessAction.APPLY_ROLES -> {
                    applyRoles(target.snapshot, codes, templates)
                }

                StaffAccessAction.SET_DELEGATIONS -> {
                    if (!AuthorizationPolicy().isTenantAdministrator(actor, actorAccess)) throw AuthorizationFailure("OWNER_REQUIRED")
                    AccessSnapshot(target.snapshot.roleCodes, target.snapshot.permissionCodes, codes)
                }
            }
        when (action) {
            StaffAccessAction.GRANT_PERMISSIONS, StaffAccessAction.SET_DELEGATIONS -> {
                requireAssignable(codes, permissions)
            }

            StaffAccessAction.APPLY_ROLES -> {
                requireAssignable(after.permissionCodes, permissions)
            }

            StaffAccessAction.REVOKE_PERMISSIONS -> {
                if (codes.any { it !in permissions }) {
                    throw AuthorizationFailure("INVALID_STAFF_PERMISSION", AuthorizationFailureKind.INVALID_INPUT)
                }
            }
        }
        val effectiveActor = actorAccess?.let { effective.staff(it.snapshot, permissions.values) }
        val effectiveTarget = effective.staff(target.snapshot, permissions.values)
        requireDelegatedChange(actor, actorAccess, effectiveActor, target, effectiveTarget, target.snapshot, after, templates)
        return after
    }

    fun requireAssignable(
        codes: Set<String>,
        permissions: Map<String, Permission>,
    ) {
        if (codes.any { it.isBlank() || permissions[it]?.let { p -> p.active && p.staffAssignable } != true }) {
            throw AuthorizationFailure("INVALID_STAFF_PERMISSION", AuthorizationFailureKind.INVALID_INPUT)
        }
    }

    private fun requireDelegatedChange(
        actor: AuthorizationActor,
        actorAccess: StaffAccess?,
        effectiveActor: AccessSnapshot?,
        target: StaffAccess,
        effectiveTarget: AccessSnapshot,
        before: AccessSnapshot,
        after: AccessSnapshot,
        templates: Map<String, RoleTemplate>,
    ) {
        if (AuthorizationPolicy().isTenantAdministrator(actor, actorAccess)) {
            if (actor.type == AuthorizationActorType.STAFF && actor.accommodationId != target.accommodationId) {
                throw AuthorizationFailure("STAFF_ACCESS_NOT_FOUND", AuthorizationFailureKind.NOT_FOUND)
            }
            return
        }
        if (actor.type != AuthorizationActorType.STAFF || actor.id == target.staffId) {
            throw AuthorizationFailure("SELF_PERMISSION_CHANGE_FORBIDDEN")
        }
        val authority = actorAccess ?: throw AuthorizationFailure("STAFF_ACCESS_MISSING")
        if (authority.staffId != actor.id || authority.accommodationId != target.accommodationId ||
            actor.accommodationId != target.accommodationId
        ) {
            throw AuthorizationFailure("STAFF_ACCESS_NOT_FOUND", AuthorizationFailureKind.NOT_FOUND)
        }
        if ("manager" in after.roleCodes || "manager" in before.roleCodes) throw AuthorizationFailure("DELEGATION_SCOPE_EXCEEDED")
        val effectiveSnapshot = requireNotNull(effectiveActor)
        if ("authorization.staff_access.update" !in effectiveSnapshot.permissionCodes) throw AuthorizationFailure("PERMISSION_DENIED")
        val scope = effectiveSnapshot.delegatablePermissionCodes
        // A delegate never edits a colleague who holds access beyond what the delegate may hand out.
        if (!scope.containsAll(effectiveTarget.permissionCodes)) throw AuthorizationFailure("DELEGATION_SCOPE_EXCEEDED")
        val delta = (before.permissionCodes - after.permissionCodes) + (after.permissionCodes - before.permissionCodes)
        if (!scope.containsAll(delta)) throw AuthorizationFailure("DELEGATION_SCOPE_EXCEEDED")
        // Each added or removed role must lie fully in scope, even when the permission delta is empty.
        val roleDelta = (before.roleCodes - after.roleCodes) + (after.roleCodes - before.roleCodes)
        if (roleDelta.any { templates[it]?.permissionCodes?.let(scope::containsAll) != true }) {
            throw AuthorizationFailure("DELEGATION_SCOPE_EXCEEDED")
        }
        if (before.delegatablePermissionCodes != after.delegatablePermissionCodes) throw AuthorizationFailure("OWNER_REQUIRED")
    }

    fun applyRoles(
        current: AccessSnapshot,
        roleCodes: Set<String>,
        templates: Map<String, RoleTemplate>,
    ): AccessSnapshot {
        if (roleCodes.any {
                templates[it]?.active != true
            }
        ) {
            throw AuthorizationFailure("INVALID_ROLE_TEMPLATE", AuthorizationFailureKind.INVALID_INPUT)
        }
        return AccessSnapshot(
            roleCodes = roleCodes.toSet(),
            permissionCodes = roleCodes.flatMap { templates.getValue(it).permissionCodes }.toSet(),
            delegatablePermissionCodes = current.delegatablePermissionCodes,
        )
    }
}
