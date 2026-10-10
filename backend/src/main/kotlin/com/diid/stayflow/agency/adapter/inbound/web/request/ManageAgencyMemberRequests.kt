package com.diid.stayflow.agency.adapter.inbound.web.request

import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size
import java.time.Instant

data class UpdateAgencyMemberRequest(
    @field:NotBlank @field:Size(max = 200) val name: String,
    @field:NotBlank @field:Email @field:Size(max = 254) val email: String,
    val expectedUpdatedAt: Instant,
    @field:Size(max = 50) val phone: String? = null,
)

data class ChangeAgencyMemberStatusRequest(
    val active: Boolean,
    val expectedUpdatedAt: Instant,
)
