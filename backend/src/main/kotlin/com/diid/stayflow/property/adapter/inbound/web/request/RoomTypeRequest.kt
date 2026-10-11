package com.diid.stayflow.property.adapter.inbound.web.request

import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull

data class RoomTypeRequest(
    @field:NotBlank val code: String,
    @field:NotBlank val name: String,
    @field:NotNull val standardAdult: Int?,
    @field:NotNull val standardChildren: Int?,
    @field:NotNull val maxAdult: Int?,
    @field:NotNull val maxChildren: Int?,
)
