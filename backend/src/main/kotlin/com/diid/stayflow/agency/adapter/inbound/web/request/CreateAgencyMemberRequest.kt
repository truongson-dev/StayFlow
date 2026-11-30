package com.diid.stayflow.agency.adapter.inbound.web.request

import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size

data class CreateAgencyMemberRequest(
    @field:NotBlank @field:Size(max = 200) val name: String,
    @field:NotBlank @field:Email @field:Size(max = 254) val email: String,
    @field:NotBlank @field:Size(max = 128) val password: String,
    @field:Pattern(regexp = "ADMINISTRATOR|CONSULTANT|CUSTOMER_CARE") val role: String,
    @field:Size(max = 50) val phone: String? = null,
)
