package com.diid.stayflow.property.domain.service

import com.diid.stayflow.property.domain.exception.forbidden
import com.diid.stayflow.property.domain.exception.missing
import com.diid.stayflow.property.domain.model.Accommodation
import com.diid.stayflow.property.domain.model.PropertyActor
import com.diid.stayflow.property.domain.model.PropertyActorKind

/** Ownership, actor scope and resource lifecycle are Property invariants, independent of a permission provider. */
class PropertyAccessPolicy {
    fun requireAgency(actor: PropertyActor) {
        if (actor.kind != PropertyActorKind.AGENCY || actor.id.isBlank() || actor.accommodationId != null) forbidden()
    }

    fun requireOwner(actor: PropertyActor) {
        if (actor.kind != PropertyActorKind.OWNER || actor.id.isBlank() || actor.accommodationId != null) forbidden()
    }

    fun requireAccess(
        actor: PropertyActor,
        accommodation: Accommodation,
        tenantAdministrator: Boolean = false,
    ) {
        if (accommodation.deletedAt != null) missing()
        when (actor.kind) {
            PropertyActorKind.OWNER -> {
                requireOwner(actor)
                if (accommodation.ownerId != actor.id) missing()
            }

            PropertyActorKind.STAFF -> {
                if (actor.id.isBlank() || actor.accommodationId != accommodation.id) missing()
                if (accommodation.status != "active" && !tenantAdministrator) forbidden()
            }

            PropertyActorKind.AGENCY -> {
                requireAgency(actor)
                if (accommodation.agencyId != actor.agencyOrganizationId ||
                    (actor.agencyAccommodationIds != null && accommodation.id !in actor.agencyAccommodationIds)
                ) {
                    missing()
                }
            }

            PropertyActorKind.ADMIN -> {
                if (actor.id.isBlank() || actor.accommodationId != null) forbidden()
            }

            PropertyActorKind.GUEST -> {
                forbidden()
            }
        }
    }
}
