package com.diid.stayflow.agency.adapter.inbound.web.request

import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank

data class CreateAgencyRequest(
    @field:NotBlank val name: String,
    @field:Email val email: String,
    val phone: String? = null,
    @field:NotBlank val password: String,
)

data class UpdateAgencyRequest(
    @field:NotBlank val name: String,
    @field:Email val email: String,
    val phone: String? = null,
)

data class AgencyStatusRequest(
    @field:jakarta.validation.constraints.NotNull val active: Boolean?,
    val transferToAgencyId: String? = null,
)
