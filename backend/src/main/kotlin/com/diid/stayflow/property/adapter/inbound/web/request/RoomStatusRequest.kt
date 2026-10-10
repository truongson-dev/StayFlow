package com.diid.stayflow.property.adapter.inbound.web.request
import jakarta.validation.constraints.NotBlank

data class RoomStatusRequest(
    @field:NotBlank val code: String,
    @field:NotBlank val name: String,
    val description: String? = null,
    val sortOrder: Int = 0,
)
