package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.query.ListAccommodationsQuery
import com.diid.stayflow.property.application.result.AccommodationResult
import com.diid.stayflow.property.application.result.PropertyPage

interface ListAccommodationsUseCase {
    fun execute(input: ListAccommodationsQuery): PropertyPage<AccommodationResult>
}
