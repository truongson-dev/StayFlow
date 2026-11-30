package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.result.AccommodationContextResult

interface ReadAccommodationContextUseCase {
    fun execute(
        accommodationId: String,
        lock: Boolean = false,
    ): AccommodationContextResult?
}
