package com.diid.stayflow.property.adapter.outbound.persistence
import com.diid.stayflow.property.adapter.outbound.persistence.mapper.RoomTypePersistenceMapper
import com.diid.stayflow.property.domain.model.RoomType
import com.diid.stayflow.property.domain.port.outbound.RoomTypeRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType

class JpaRoomTypeRepository(
    private val rows: SpringDataRoomTypeRepository,
    private val mapper: RoomTypePersistenceMapper,
    private val em: EntityManager,
) : RoomTypeRepository {
    override fun find(
        scope: String,
        id: String,
        lock: Boolean,
    ): RoomType? =
        (if (lock) rows.findLocked(scope, id) else rows.findByIdAndAccommodationId(id, scope))
            ?.also {
                if (lock) em.refresh(it, LockModeType.PESSIMISTIC_WRITE)
            }?.let(mapper::toDomain)

    override fun list(
        scope: String,
        active: Boolean?,
        offset: Int,
        limit: Int,
    ) = rows.listScoped(scope, active, PropertyOffsetPage(offset, limit)).map(mapper::toDomain)

    override fun save(resource: RoomType): RoomType = mapper.toDomain(rows.saveAndFlush(mapper.toEntity(resource)))
}
