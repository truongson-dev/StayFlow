package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.ReadAccommodationUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyCapability
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.query.ReadAccommodationQuery
import com.diid.stayflow.property.application.result.AccommodationResult
import com.diid.stayflow.property.application.service.mapper.toResult
import java.time.Clock
import java.util.UUID

class ReadAccommodationService(
    private val work: PropertyUnitOfWork,
    private val access: PropertyAccess,
) : ReadAccommodationUseCase {
    override fun execute(input: ReadAccommodationQuery): AccommodationResult =
        work
            .execute {
                access.require(input.actor, input.accommodationId, PropertyCapability.ACCOMMODATION_READ)
            }.toResult()
}
