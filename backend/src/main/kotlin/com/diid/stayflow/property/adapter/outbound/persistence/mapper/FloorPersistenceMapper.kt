package com.diid.stayflow.property.adapter.outbound.persistence.mapper
import com.diid.stayflow.property.adapter.outbound.persistence.entity.FloorJpaEntity
import com.diid.stayflow.property.domain.model.Floor

class FloorPersistenceMapper {
    fun toDomain(row: FloorJpaEntity) =
        Floor.rehydrate(row.id, row.accommodationId, row.code, row.name, row.sortOrder, row.isActive, row.createdAt, row.updatedAt)

    fun toEntity(resource: Floor) =
        FloorJpaEntity(
            resource.id,
            resource.accommodationId,
            resource.code,
            resource.name,
            resource.sortOrder,
            resource.isActive,
            resource.createdAt,
            resource.updatedAt,
        )
}
