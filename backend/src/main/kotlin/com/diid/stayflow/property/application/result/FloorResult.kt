package com.diid.stayflow.property.application.result
import java.time.Instant

data class FloorResult(
    val id: String,
    val accommodationId: String,
    val code: String,
    val name: String,
    val sortOrder: Int,
    val isActive: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
)
