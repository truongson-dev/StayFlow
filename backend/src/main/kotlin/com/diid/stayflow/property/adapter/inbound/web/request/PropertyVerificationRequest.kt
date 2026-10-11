package com.diid.stayflow.property.adapter.inbound.web.request
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern

data class PropertyVerificationRequest(
    @field:NotBlank val challengeId: String,
    @field:NotBlank @field:Pattern(regexp = "[0-9]{6}") val code: String,
)
