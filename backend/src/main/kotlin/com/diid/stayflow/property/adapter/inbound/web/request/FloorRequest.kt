package com.diid.stayflow.property.adapter.inbound.web.request
import jakarta.validation.constraints.NotBlank

data class FloorRequest(
    @field:NotBlank val code: String,
    @field:NotBlank val name: String,
    val sortOrder: Int = 0,
)
