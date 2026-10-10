package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.ListOwnedAccommodationIdsUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.domain.exception.invalid
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository

class ListOwnedAccommodationIdsService(
    private val work: PropertyUnitOfWork,
    private val properties: AccommodationRepository,
) : ListOwnedAccommodationIdsUseCase {
    override fun execute(
        ownerId: String?,
        agencyId: String?,
    ): Set<String> =
        work.execute {
            if ((ownerId == null) == (agencyId == null)) invalid("Provide exactly one ownership selector")
            properties.listOwnedIds(ownerId, agencyId)
        }
}
