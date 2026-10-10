package com.diid.stayflow.property.application.result
import java.time.Instant

data class RoomTypeResult(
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
