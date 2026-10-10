package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.query.ReadAccommodationQuery
import com.diid.stayflow.property.application.result.AccommodationOwnerResult

interface ReadAccommodationOwnerUseCase {
    fun execute(input: ReadAccommodationQuery): AccommodationOwnerResult
}
