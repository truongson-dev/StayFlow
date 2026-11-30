package com.diid.stayflow.authorization.domain.service

import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.diid.stayflow.authorization.domain.model.AdminAccess
import com.diid.stayflow.authorization.domain.model.AdminActorType
import com.diid.stayflow.authorization.domain.model.AdminPermission

/** Platform permissions never replace Property/Support resource invariants. */
class AdminAccessPolicy {
    fun effective(
        access: AdminAccess,
        catalog: Collection<AdminPermission>,
    ): Set<String> {
        val active = catalog.filter { it.active }.map { it.code }.toSet()
        return if (access.actor.type == AdminActorType.ADMIN) active else access.permissionCodes.intersect(active)
    }

    fun require(
        access: AdminAccess,
        code: String,
        catalog: Collection<AdminPermission>,
    ) {
        if (code !in effective(access, catalog)) throw AuthorizationFailure("PERMISSION_DENIED")
    }

    fun requireCodes(
        codes: Set<String>,
        catalog: Collection<AdminPermission>,
    ) {
        if (codes.size > 100 ||
            !catalog.filter { it.active }.map { it.code }.containsAll(codes)
        ) {
            throw AuthorizationFailure("INVALID_ADMIN_PERMISSION", AuthorizationFailureKind.INVALID_INPUT)
        }
    }

    fun change(
        actor: AdminAccess,
        target: AdminAccess,
        action: String,
        codes: Set<String>,
        catalog: Collection<AdminPermission>,
    ): Set<String> {
        require(actor, "admin.access.update", catalog)
        if (target.actor.type ==
            AdminActorType.ADMIN
        ) {
            throw AuthorizationFailure("ADMIN_HAS_FULL_ACCESS", AuthorizationFailureKind.CONFLICT)
        }
        if (actor.actor.type == AdminActorType.AGENCY && action != "REVOKE" && !effective(actor, catalog).containsAll(codes)) {
            throw AuthorizationFailure("PERMISSION_DENIED")
        }
        // Direct grants only: no implied delegation graph or template membership.
        return when (action) {
            "GRANT" -> {
                requireCodes(codes, catalog)
                target.permissionCodes + codes
            }

            "REVOKE" -> {
                if (!catalog
                        .map {
                            it.code
                        }.containsAll(codes)
                ) {
                    throw AuthorizationFailure("INVALID_ADMIN_PERMISSION", AuthorizationFailureKind.INVALID_INPUT)
                }
                target.permissionCodes -
                    codes
            }

            "REPLACE", "APPLY_TEMPLATE" -> {
                requireCodes(codes, catalog)
                codes
            }

            else -> {
                throw AuthorizationFailure("INVALID_INPUT", AuthorizationFailureKind.INVALID_INPUT)
            }
        }
    }
}
