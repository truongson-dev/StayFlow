package com.diid.stayflow.property.adapter.inbound.web.request
import jakarta.validation.constraints.NotBlank

/**
 * Fields are nullable so `POST` binds any JSON object and the use case authorizes before it judges the body; the
 * create mapping validates after authorization, while `PUT` still validates on binding.
 */
data class RoomRequest(
    @field:NotBlank val code: String? = null,
    val name: String? = null,
    @field:NotBlank val roomTypeId: String? = null,
    @field:NotBlank val floorId: String? = null,
    @field:NotBlank val roomStatusId: String? = null,
)
