package com.diid.stayflow.property.adapter.outbound.persistence
import com.diid.stayflow.property.adapter.outbound.persistence.mapper.FloorPersistenceMapper
import com.diid.stayflow.property.domain.model.Floor
import com.diid.stayflow.property.domain.port.outbound.FloorRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType

class JpaFloorRepository(
    private val rows: SpringDataFloorRepository,
    private val mapper: FloorPersistenceMapper,
    private val em: EntityManager,
) : FloorRepository {
    override fun find(
        scope: String,
        id: String,
        lock: Boolean,
    ): Floor? =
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

    override fun save(resource: Floor): Floor = mapper.toDomain(rows.saveAndFlush(mapper.toEntity(resource)))
}
