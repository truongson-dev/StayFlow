package com.diid.stayflow.staff.adapter.outbound.persistence

import com.diid.stayflow.staff.adapter.outbound.persistence.entity.StaffActivityJpaEntity
import com.diid.stayflow.staff.adapter.outbound.persistence.mapper.StaffActivityPersistenceMapper
import com.diid.stayflow.staff.domain.model.StaffActivity
import com.diid.stayflow.staff.domain.port.outbound.StaffActivityRepository
import jakarta.persistence.EntityManager
import java.time.Instant

class JpaStaffActivityRepository(
    private val em: EntityManager,
    private val mapper: StaffActivityPersistenceMapper,
) : StaffActivityRepository {
    override fun append(activity: StaffActivity) {
        em.persist(mapper.toEntity(activity))
        em.flush()
    }

    override fun list(
        scope: String,
        staffId: String?,
        from: Instant?,
        until: Instant?,
        beforeTime: Instant?,
        beforeId: String?,
        limit: Int,
    ): List<StaffActivity> {
        val predicates = mutableListOf("a.accommodationId = :scope")
        if (staffId != null) predicates += "a.staffId = :staffId"
        if (from != null) predicates += "a.occurredAt >= :from"
        if (until != null) predicates += "a.occurredAt < :until"
        if (beforeTime != null) predicates += "(a.occurredAt < :beforeTime or (a.occurredAt = :beforeTime and a.id < :beforeId))"
        val q =
            em
                .createQuery(
                    "select a from StaffActivityJpaEntity a where " +
                        predicates.joinToString(
                            " and ",
                        ) + " order by a.occurredAt desc, a.id desc",
                    StaffActivityJpaEntity::class.java,
                ).setParameter("scope", scope)
        staffId?.let { q.setParameter("staffId", it) }
        from?.let { q.setParameter("from", it) }
        until?.let { q.setParameter("until", it) }
        if (beforeTime != null) {
            q.setParameter("beforeTime", beforeTime)
            q.setParameter("beforeId", beforeId)
        }
        return q.setMaxResults(limit).resultList.map(mapper::toDomain)
    }
}
