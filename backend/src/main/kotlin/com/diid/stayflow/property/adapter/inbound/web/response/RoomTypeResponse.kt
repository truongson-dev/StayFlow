package com.diid.stayflow.property.adapter.inbound.web.response
import java.time.Instant

data class RoomTypeResponse(
    val id: String,
    val accommodationId: String,
    val code: String,
    val name: String,
    val standardAdult: Int,
    val standardChildren: Int,
    val maxAdult: Int,
    val maxChildren: Int,
    val isActive: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
)
