package com.diid.stayflow.authentication.adapter.inbound.web.request

import jakarta.validation.constraints.NotBlank

data class ChangeAccountPasswordRequest(
    @field:NotBlank val currentPassword: String,
    @field:NotBlank val newPassword: String,
)
