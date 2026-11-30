package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.query.ReadAccommodationQuery
import com.diid.stayflow.property.application.result.AccommodationResult

interface ReadAccommodationUseCase {
    fun execute(input: ReadAccommodationQuery): AccommodationResult
}
