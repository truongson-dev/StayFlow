package com.diid.stayflow.property.adapter.inbound.web.request

import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size
import java.time.Instant

data class ChangeRoomOperationalStatusRequest(
    @field:NotBlank val statusId: String,
    val expectedUpdatedAt: Instant,
    @field:NotBlank @field:Size(max = 500) val reason: String,
)
