package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.outbound.ActorContextReader
import com.diid.stayflow.authorization.application.port.outbound.PropertyContextReader
import com.diid.stayflow.authorization.application.port.outbound.PropertyEntitlementSnapshot
import com.diid.stayflow.authorization.application.port.outbound.StaffDutyReader
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import com.diid.stayflow.authorization.domain.model.AuthorizationActorType
import com.diid.stayflow.authorization.domain.model.AuthorizationPropertyContext
import com.diid.stayflow.authorization.domain.port.outbound.PermissionRepository
import com.diid.stayflow.authorization.domain.port.outbound.StaffAccessRepository
import com.diid.stayflow.authorization.domain.service.AuthorizationPolicy

/** Gathers current facts and owns lock ordering; domain policy owns each access decision. */
class AuthorizationGuard(
    private val actors: ActorContextReader,
    private val properties: PropertyContextReader,
    private val permissions: PermissionRepository,
    private val accesses: StaffAccessRepository,
    private val policy: AuthorizationPolicy,
    private val duty: StaffDutyReader,
    private val entitlements: com.diid.stayflow.authorization.application.port.outbound.PropertyEntitlementReader,
) {
    fun propertyEntitlements(accommodationId: String): PropertyEntitlementSnapshot {
        val property = properties.find(accommodationId, false) ?: throw AuthorizationFailure("PERMISSION_DENIED")
        return entitlements.snapshot(property.id, property.ownerId)
    }

    fun effectivePermissions(
        property: AuthorizationPropertyContext,
        codes: Set<String>,
    ): Set<String> = codes.intersect(entitlements.permissionCodes(property.id, property.ownerId).orEmpty())

    fun effectivePermissions(
        accommodationId: String,
        codes: Set<String>,
    ): Set<String> {
        val property = properties.find(accommodationId, false) ?: throw AuthorizationFailure("PERMISSION_DENIED")
        return effectivePermissions(property, codes)
    }

    fun requireActor(
        actor: AuthorizationActor,
        lock: Boolean = false,
    ) {
        policy.requireSupportedActor(actor)
        policy.requireActiveActor(actor, actors.find(actor, lock)?.active == true)
    }

    fun requireCatalog(actor: AuthorizationActor) {
        requireAction(actor, "authorization.permission.read", actor.accommodationId)
    }

    fun requireAction(
        actor: AuthorizationActor,
        permissionCode: String,
        accommodationId: String?,
        lock: Boolean = false,
    ): AuthorizationPropertyContext? {
        requireActor(actor, lock)
        val permission = permissions.findAll().singleOrNull { it.code == permissionCode }
        policy.requireActionScope(actor, permissionCode, permission, accommodationId)
        val property = accommodationId?.let { properties.find(it, lock) }
        val access =
            if (actor.type == AuthorizationActorType.STAFF && accommodationId != null) {
                accesses.find(actor.id, accommodationId, lock)
            } else {
                null
            }
        policy.requireAction(actor, permissionCode, permission, accommodationId, property, access)
        if (property != null) {
            val enabled =
                entitlements.permissionCodes(property.id, property.ownerId)
                    ?: entitlements.lock(property.id, property.ownerId).let { throw AuthorizationFailure(it.code, params = it.params) }
            if (permissionCode !in enabled) throw AuthorizationFailure("SUBSCRIPTION_FEATURE_UNAVAILABLE")
        }
        if (policy.requiresDuty(actor, permission, access)) {
            // Keep the shift stable until this operational transaction finishes.
            policy.requireDuty(actor, permission, access, duty.onDuty(requireNotNull(accommodationId), actor.id, true))
        }
        return property
    }

    fun requireTenantAdministration(
        actor: AuthorizationActor,
        accommodationId: String,
        lock: Boolean = false,
    ) {
        requireActor(actor, lock)
        val property = properties.find(accommodationId, lock)
        val access = if (actor.type == AuthorizationActorType.STAFF) accesses.find(actor.id, accommodationId, lock) else null
        policy.requirePropertyMember(actor, accommodationId, property, access)
        if (!policy.isTenantAdministrator(actor, access)) throw AuthorizationFailure("PERMISSION_DENIED")
    }

    fun requirePropertyMember(
        actor: AuthorizationActor,
        accommodationId: String,
        lock: Boolean = false,
    ) {
        requireActor(actor)
        policy.requirePropertyMember(
            actor,
            accommodationId,
            properties.find(accommodationId, lock),
            if (actor.type == AuthorizationActorType.STAFF) accesses.find(actor.id, accommodationId, lock) else null,
        )
    }
}
