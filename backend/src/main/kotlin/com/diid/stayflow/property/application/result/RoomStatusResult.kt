package com.diid.stayflow.property.application.result
import java.time.Instant

data class RoomStatusResult(
    val id: String,
    val accommodationId: String,
    val code: String,
    val name: String,
    val description: String?,
    val sortOrder: Int,
    val isActive: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
)
