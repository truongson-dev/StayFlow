package com.diid.stayflow.property.adapter.outbound.persistence.mapper

import com.diid.stayflow.property.adapter.outbound.persistence.entity.RoomJpaEntity
import com.diid.stayflow.property.domain.model.Room
import java.time.Instant

/** Fresh scalar storage view, never a managed persistence entity. */
data class RoomSnapshot(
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
    val statusGeneration: Long = 0,
)

class RoomPersistenceMapper {
    fun toDomain(row: RoomJpaEntity): Room =
        toDomain(
            RoomSnapshot(
                row.id,
                row.accommodationId,
                row.code,
                row.name,
                row.roomTypeId,
                row.floorId,
                row.roomStatusId,
                row.isActive,
                row.createdAt,
                row.updatedAt,
                row.statusGeneration,
            ),
        )

    fun toDomain(row: RoomSnapshot): Room =
        Room.rehydrate(
            row.id,
            row.accommodationId,
            row.code,
            row.name,
            row.roomTypeId,
            row.floorId,
            row.roomStatusId,
            row.isActive,
            row.createdAt,
            row.updatedAt,
            row.statusGeneration,
        )

    fun toEntity(value: Room) =
        RoomJpaEntity(
            value.id,
            value.accommodationId,
            value.code,
            value.name,
            value.roomTypeId,
            value.floorId,
            value.roomStatusId,
            value.isActive,
            value.createdAt,
            value.updatedAt,
            value.statusGeneration,
        )
}
