package com.diid.stayflow.staff.adapter.outbound.persistence

import com.diid.stayflow.staff.adapter.outbound.persistence.entity.WorkShiftJpaEntity
import com.diid.stayflow.staff.adapter.outbound.persistence.mapper.WorkShiftPersistenceMapper
import com.diid.stayflow.staff.domain.model.WorkShift
import com.diid.stayflow.staff.domain.port.outbound.WorkShiftRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType
import java.time.Instant

class JpaWorkShiftRepository(
    private val em: EntityManager,
    private val mapper: WorkShiftPersistenceMapper,
) : WorkShiftRepository {
    override fun find(
        scope: String,
        staffId: String,
        id: String?,
        lock: Boolean,
    ): WorkShift? {
        val q =
            em
                .createQuery(
                    "select s from WorkShiftJpaEntity s where s.accommodationId = :scope and s.staffId = :staffId and " +
                        (if (id == null) "s.endedAt is null" else "s.id = :id") +
                        " order by s.startedAt desc, s.id desc",
                    WorkShiftJpaEntity::class.java,
                ).setParameter("scope", scope)
                .setParameter("staffId", staffId)
        if (id != null) q.setParameter("id", id)
        if (lock) q.lockMode = LockModeType.PESSIMISTIC_WRITE
        return q
            .setMaxResults(
                1,
            ).resultList
            .firstOrNull()
            ?.also { if (lock) em.refresh(it, LockModeType.PESSIMISTIC_WRITE) }
            ?.let(mapper::toDomain)
    }

    override fun due(
        now: Instant,
        limit: Int,
    ): List<WorkShift> =
        em
            .createQuery(
                "select s from WorkShiftJpaEntity s where s.endedAt is null and s.expectedEndAt <= :now order by s.expectedEndAt, s.id",
                WorkShiftJpaEntity::class.java,
            ).setParameter("now", now)
            .setMaxResults(limit)
            .resultList
            .map(mapper::toDomain)

    override fun save(shift: WorkShift): WorkShift {
        val row = em.merge(mapper.toEntity(shift))
        em.flush()
        return mapper.toDomain(row)
    }
}
