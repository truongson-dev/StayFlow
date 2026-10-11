package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.outbound.PropertyAuthorization
import com.diid.stayflow.property.application.port.outbound.PropertyCapability
import com.diid.stayflow.property.domain.exception.missing
import com.diid.stayflow.property.domain.model.Accommodation
import com.diid.stayflow.property.domain.model.PropertyActor
import com.diid.stayflow.property.domain.model.PropertyActorKind
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository
import com.diid.stayflow.property.domain.service.PropertyAccessPolicy

class PropertyAccess(
    private val permissions: PropertyAuthorization,
    private val repository: AccommodationRepository,
    private val policy: PropertyAccessPolicy,
) {
    fun require(
        actor: PropertyActor,
        scope: String,
        capability: PropertyCapability,
        lock: Boolean = false,
    ): Accommodation {
        if (actor.kind == PropertyActorKind.ADMIN &&
            capability !in
            setOf(
                PropertyCapability.ACCOMMODATION_READ,
                PropertyCapability.ACCOMMODATION_SUSPEND,
                PropertyCapability.ACCOMMODATION_RESUME,
            )
        ) {
            com.diid.stayflow.property.domain.exception
                .forbidden()
        }
        if (actor.kind == PropertyActorKind.AGENCY && capability !in
            setOf(
                PropertyCapability.ACCOMMODATION_READ,
                PropertyCapability.ACCOMMODATION_UPDATE,
                PropertyCapability.ACCOMMODATION_SUSPEND,
                PropertyCapability.ACCOMMODATION_RESUME,
            )
        ) {
            com.diid.stayflow.property.domain.exception
                .forbidden()
        }
        permissions.requireCapability(actor, scope, capability, lock)
        val accommodation = repository.find(scope, lock) ?: missing()
        val manager = actor.kind == PropertyActorKind.STAFF && accommodation.status != "active"
        if (manager) permissions.requireCapability(actor, scope, PropertyCapability.TENANT_ADMINISTER, lock)
        policy.requireAccess(actor, accommodation, manager)
        return accommodation
    }

    /** [require] with the first of the capabilities the actor holds; holding none fails as [first] does. */
    fun requireAny(
        actor: PropertyActor,
        scope: String,
        first: PropertyCapability,
        vararg others: PropertyCapability,
    ): Accommodation = require(actor, scope, (listOf(first) + others).firstOrNull { permissions.allows(actor, scope, it) } ?: first)

    fun create(actor: PropertyActor) {
        permissions.requireCapability(actor, null, PropertyCapability.ACCOMMODATION_CREATE, true)
        policy.requireAgency(actor)
    }

    fun listOwned(actor: PropertyActor) {
        policy.requireOwner(actor)
        permissions.requireCapability(actor, null, PropertyCapability.ACCOMMODATION_READ)
    }

    fun listAdmin(actor: PropertyActor) {
        if (actor.kind != PropertyActorKind.ADMIN) {
            com.diid.stayflow.property.domain.exception
                .forbidden()
        }
        permissions.requireCapability(actor, null, PropertyCapability.ACCOMMODATION_READ)
    }

    fun listAgency(actor: PropertyActor) {
        policy.requireAgency(actor)
        permissions.requireCapability(actor, null, PropertyCapability.ACCOMMODATION_READ)
    }

    /** Platform Admin may change availability, but gains no other tenant administration operations. */
    fun availabilityAdministrator(
        actor: PropertyActor,
        scope: String,
    ) {
        if (actor.kind != PropertyActorKind.ADMIN) tenantAdministrator(actor, scope)
        // require() below checks the live admin.client.status grant and resource scope for every actor.
    }

    fun tenantAdministrator(
        actor: PropertyActor,
        scope: String,
    ) {
        when (actor.kind) {
            PropertyActorKind.AGENCY -> policy.requireAgency(actor)
            PropertyActorKind.STAFF -> permissions.requireCapability(actor, scope, PropertyCapability.TENANT_ADMINISTER)
            else -> policy.requireOwner(actor)
        }
    }
}
