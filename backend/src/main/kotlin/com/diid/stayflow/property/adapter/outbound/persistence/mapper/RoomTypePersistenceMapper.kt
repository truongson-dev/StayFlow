package com.diid.stayflow.property.adapter.outbound.persistence.mapper
import com.diid.stayflow.property.adapter.outbound.persistence.entity.RoomTypeJpaEntity
import com.diid.stayflow.property.domain.model.RoomType

class RoomTypePersistenceMapper {
    fun toDomain(row: RoomTypeJpaEntity) =
        RoomType.rehydrate(
            row.id,
            row.accommodationId,
            row.code,
            row.name,
            row.standardAdult,
            row.standardChildren,
            row.maxAdult,
            row.maxChildren,
            row.isActive,
            row.createdAt,
            row.updatedAt,
        )

    fun toEntity(resource: RoomType) =
        RoomTypeJpaEntity(
            resource.id,
            resource.accommodationId,
            resource.code,
            resource.name,
            resource.standardAdult,
            resource.standardChildren,
            resource.maxAdult,
            resource.maxChildren,
            resource.isActive,
            resource.createdAt,
            resource.updatedAt,
        )
}
