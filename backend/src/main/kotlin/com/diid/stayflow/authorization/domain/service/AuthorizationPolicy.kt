package com.diid.stayflow.authorization.domain.service

import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import com.diid.stayflow.authorization.domain.model.AuthorizationActorType
import com.diid.stayflow.authorization.domain.model.AuthorizationPropertyContext
import com.diid.stayflow.authorization.domain.model.Permission
import com.diid.stayflow.authorization.domain.model.StaffAccess

/** Pure authorization decisions over facts gathered by application ports and repositories. */
class AuthorizationPolicy {
    fun requireSupportedActor(actor: AuthorizationActor) {
        if (actor.type == AuthorizationActorType.GUEST) throw AuthorizationFailure("PERMISSION_DENIED")
    }

    fun requireActiveActor(
        actor: AuthorizationActor,
        active: Boolean,
    ) {
        requireSupportedActor(actor)
        if (!active) throw AuthorizationFailure("ACTOR_UNAVAILABLE", AuthorizationFailureKind.UNAUTHENTICATED)
    }

    fun requireAction(
        actor: AuthorizationActor,
        permissionCode: String,
        permission: Permission?,
        accommodationId: String?,
        property: AuthorizationPropertyContext?,
        access: StaffAccess?,
    ) {
        requireActionScope(actor, permissionCode, permission, accommodationId)
        if (accommodationId == null) return
        val scope = property?.takeIf { it.visible && it.id == accommodationId } ?: notFound()
        when (actor.type) {
            AuthorizationActorType.OWNER -> {
                if (scope.ownerId != actor.id) notFound()
            }

            AuthorizationActorType.STAFF -> {
                if (!scope.availableToStaff && !isTenantAdministrator(actor, access)) throw AuthorizationFailure("PERMISSION_DENIED")
                val grant = access ?: throw AuthorizationFailure("STAFF_ACCESS_MISSING")
                if (grant.staffId != actor.id || grant.accommodationId != accommodationId) notFound()
                if (!isTenantAdministrator(actor, grant) &&
                    (permission?.staffAssignable != true || permissionCode !in grant.snapshot.permissionCodes)
                ) {
                    throw AuthorizationFailure("PERMISSION_DENIED")
                }
            }

            AuthorizationActorType.GUEST -> {
                throw AuthorizationFailure("PERMISSION_DENIED")
            }
        }
    }

    fun requireActionScope(
        actor: AuthorizationActor,
        permissionCode: String,
        permission: Permission?,
        accommodationId: String?,
    ) {
        if (permission?.active != true) throw AuthorizationFailure("PERMISSION_DENIED")
        if (accommodationId == null) {
            if (permissionCode !in setOf("property.accommodation.create", "property.accommodation.read", "authorization.permission.read")) {
                throw AuthorizationFailure("ACCOMMODATION_REQUIRED", AuthorizationFailureKind.INVALID_INPUT)
            }
            if (actor.type != AuthorizationActorType.OWNER) throw AuthorizationFailure("PERMISSION_DENIED")
            return
        }
        if (actor.type == AuthorizationActorType.STAFF && actor.accommodationId != accommodationId) notFound()
    }

    /** Authority follows the current tenant membership, never role claims cached in a token. */
    fun isTenantAdministrator(
        actor: AuthorizationActor,
        access: StaffAccess?,
    ): Boolean =
        actor.type == AuthorizationActorType.OWNER ||
            (
                actor.type == AuthorizationActorType.STAFF && access?.staffId == actor.id &&
                    access.accommodationId == actor.accommodationId && "manager" in access.snapshot.roleCodes
            )

    fun requiresDuty(
        actor: AuthorizationActor,
        permission: Permission?,
        access: StaffAccess?,
    ): Boolean =
        actor.type == AuthorizationActorType.STAFF && permission?.requiresWorkShift == true &&
            "manager" !in access?.snapshot?.roleCodes.orEmpty()

    /** Login grants identity; operational staff permissions still require a live shift. Supervisors retain their exemption. */
    fun requireDuty(
        actor: AuthorizationActor,
        permission: Permission?,
        access: StaffAccess?,
        onDuty: Boolean,
    ) {
        if (requiresDuty(actor, permission, access) && !onDuty) throw AuthorizationFailure("WORK_SHIFT_REQUIRED")
    }

    fun requirePropertyMember(
        actor: AuthorizationActor,
        accommodationId: String,
        property: AuthorizationPropertyContext?,
        access: StaffAccess? = null,
    ) {
        val scope = property?.takeIf { it.visible && it.id == accommodationId } ?: notFound()
        when (actor.type) {
            AuthorizationActorType.OWNER -> {
                if (scope.ownerId != actor.id) notFound()
            }

            AuthorizationActorType.STAFF -> {
                if (actor.accommodationId != accommodationId ||
                    (!scope.availableToStaff && !isTenantAdministrator(actor, access))
                ) {
                    notFound()
                }
            }

            AuthorizationActorType.GUEST -> {
                throw AuthorizationFailure("PERMISSION_DENIED")
            }
        }
    }

    private fun notFound(): Nothing = throw AuthorizationFailure("ACCOMMODATION_NOT_FOUND", AuthorizationFailureKind.NOT_FOUND)
}
