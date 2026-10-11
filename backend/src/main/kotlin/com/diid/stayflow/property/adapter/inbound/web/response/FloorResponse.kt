package com.diid.stayflow.property.adapter.inbound.web.response
import java.time.Instant

data class FloorResponse(
    val id: String,
    val accommodationId: String,
    val code: String,
    val name: String,
    val sortOrder: Int,
    val isActive: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
)
