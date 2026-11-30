package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.ReadAccommodationOwnerUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyCapability
import com.diid.stayflow.property.application.port.outbound.PropertyCustomerAccounts
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.query.ReadAccommodationQuery
import com.diid.stayflow.property.application.result.AccommodationOwnerResult
import com.diid.stayflow.property.domain.exception.forbidden
import com.diid.stayflow.property.domain.exception.missing
import com.diid.stayflow.property.domain.model.PropertyActorKind

/** The hotel's member directory exposes its Owner only to that Owner and its tenant-administering Staff. */
class ReadAccommodationOwnerService(
    private val work: PropertyUnitOfWork,
    private val access: PropertyAccess,
    private val customers: PropertyCustomerAccounts,
) : ReadAccommodationOwnerUseCase {
    override fun execute(input: ReadAccommodationQuery): AccommodationOwnerResult =
        work.execute {
            if (input.actor.kind != PropertyActorKind.OWNER && input.actor.kind != PropertyActorKind.STAFF) forbidden()
            val accommodation = access.require(input.actor, input.accommodationId, PropertyCapability.ACCOMMODATION_READ)
            if (input.actor.kind == PropertyActorKind.STAFF) access.tenantAdministrator(input.actor, input.accommodationId)
            customers.contacts(setOf(accommodation.ownerId))[accommodation.ownerId] ?: missing()
        }
}
