package com.diid.stayflow.staff.adapter.inbound.web.request

import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size

data class CreateStaffRequest(
    @field:NotBlank val email: String,
    @field:NotBlank val name: String,
    val phone: String? = null,
    @field:Size(min = 6, max = 128) val password: String,
    @field:NotBlank val roleCode: String,
    val challengeId: String? = null,
    val code: String? = null,
)

data class StaffStatusRequest(
    @field:NotNull val active: Boolean?,
)

data class UpdateStaffProfileRequest(
    @field:NotBlank val name: String,
    @field:NotBlank val email: String,
    val phone: String? = null,
)
