package com.diid.stayflow.property.adapter.outbound.persistence
import com.diid.stayflow.property.adapter.outbound.persistence.mapper.RoomStatusPersistenceMapper
import com.diid.stayflow.property.domain.model.RoomStatus
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType

class JpaRoomStatusRepository(
    private val rows: SpringDataRoomStatusRepository,
    private val mapper: RoomStatusPersistenceMapper,
    private val em: EntityManager,
) : RoomStatusRepository {
    override fun find(
        scope: String,
        id: String,
        lock: Boolean,
    ): RoomStatus? =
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

    override fun save(resource: RoomStatus): RoomStatus = mapper.toDomain(rows.saveAndFlush(mapper.toEntity(resource)))
}
