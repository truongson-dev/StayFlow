package com.diid.stayflow.property.adapter.inbound.web.response
import java.time.Instant

data class RoomResponse(
    val id: String,
    val accommodationId: String,
    val code: String,
    val name: String?,
    val roomTypeId: String,
    val floorId: String,
    val roomStatusId: String,
    val isActive: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
)
