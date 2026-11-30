package com.diid.stayflow.property.adapter.outbound.persistence.mapper
import com.diid.stayflow.property.adapter.outbound.persistence.entity.RoomStatusJpaEntity
import com.diid.stayflow.property.domain.model.RoomStatus

class RoomStatusPersistenceMapper {
    fun toDomain(row: RoomStatusJpaEntity) =
        RoomStatus.rehydrate(
            row.id,
            row.accommodationId,
            row.code,
            row.name,
            row.description,
            row.sortOrder,
            row.isActive,
            row.createdAt,
            row.updatedAt,
        )

    fun toEntity(resource: RoomStatus) =
        RoomStatusJpaEntity(
            resource.id,
            resource.accommodationId,
            resource.code,
            resource.name,
            resource.description,
            resource.sortOrder,
            resource.isActive,
            resource.createdAt,
            resource.updatedAt,
        )
}
