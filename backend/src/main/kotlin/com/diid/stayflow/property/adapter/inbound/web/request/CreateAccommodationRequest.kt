package com.diid.stayflow.property.adapter.inbound.web.request

import jakarta.validation.Valid
import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank

data class CustomerRequest(
    @field:NotBlank val name: String,
    @field:Email val email: String,
    val phone: String? = null,
    @field:NotBlank val password: String,
)

data class CreateAccommodationRequest(
    @field:Valid val accommodation: AccommodationRequest,
    @field:Valid val customer: CustomerRequest? = null,
    val ownerId: String? = null,
)
