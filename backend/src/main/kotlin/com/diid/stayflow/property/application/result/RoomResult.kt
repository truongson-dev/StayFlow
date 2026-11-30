package com.diid.stayflow.property.application.result
import java.time.Instant

data class RoomResult(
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
