package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.result.AccommodationPmsModeResult

/** System read without an actor; joins the caller's transaction and throws PROPERTY_NOT_FOUND for missing or deleted rows. */
interface ReadAccommodationPmsModeUseCase {
    fun execute(accommodationId: String): AccommodationPmsModeResult
}
