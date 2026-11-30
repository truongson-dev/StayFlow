package com.diid.stayflow.finance.adapter.outbound.persistence

import com.diid.stayflow.finance.adapter.outbound.persistence.entity.BusinessDayJpaEntity
import com.diid.stayflow.finance.domain.exception.conflict
import com.diid.stayflow.finance.domain.model.BusinessDay
import com.diid.stayflow.finance.domain.model.FinanceActorRef
import com.diid.stayflow.finance.domain.port.outbound.BusinessDayRepository
import jakarta.persistence.EntityManager
import java.time.LocalDate

class JpaBusinessDayRepository(
    private val em: EntityManager,
) : BusinessDayRepository {
    override fun current(accommodationId: String): BusinessDay? =
        em
            .createQuery(
                "select d from BusinessDayJpaEntity d where d.accommodationId=:scope and d.closedAt is null",
                BusinessDayJpaEntity::class.java,
            ).setParameter("scope", accommodationId)
            .resultList
            .singleOrNull()
            ?.domain()

    override fun find(
        accommodationId: String,
        date: LocalDate,
    ): BusinessDay? =
        em
            .createQuery(
                "select d from BusinessDayJpaEntity d where d.accommodationId=:scope and d.businessDate=:date",
                BusinessDayJpaEntity::class.java,
            ).setParameter("scope", accommodationId)
            .setParameter("date", date)
            .resultList
            .singleOrNull()
            ?.domain()

    override fun insert(day: BusinessDay) {
        em.persist(
            BusinessDayJpaEntity(
                day.id,
                day.accommodationId,
                day.date,
                day.openedAt,
                day.closedAt,
                day.closedBy?.type,
                day.closedBy?.id,
                day.note,
            ),
        )
        em.flush()
    }

    override fun closedBefore(
        accommodationId: String,
        before: LocalDate?,
        limit: Int,
    ): List<BusinessDay> {
        require(limit in 1..101)
        val query =
            em
                .createQuery(
                    "select d from BusinessDayJpaEntity d where d.accommodationId=:scope and d.closedAt is not null" +
                        (if (before != null) " and d.businessDate<:before" else "") + " order by d.businessDate desc",
                    BusinessDayJpaEntity::class.java,
                ).setParameter("scope", accommodationId)
                .setMaxResults(limit)
        if (before != null) query.setParameter("before", before)
        return query.resultList.map { it.domain() }
    }

    override fun close(day: BusinessDay) {
        require(day.closedAt != null && day.closedBy != null)
        val changed =
            em
                .createQuery(
                    "update BusinessDayJpaEntity d set d.closedAt=:at, d.closedByActorType=:type, d.closedByActorId=:actor, d.note=:note " +
                        "where d.id=:id and d.accommodationId=:scope and d.businessDate=:date and d.closedAt is null",
                ).setParameter("at", day.closedAt)
                .setParameter("type", day.closedBy.type)
                .setParameter("actor", day.closedBy.id)
                .setParameter("note", day.note)
                .setParameter("id", day.id)
                .setParameter("scope", day.accommodationId)
                .setParameter("date", day.date)
                .executeUpdate()
        if (changed != 1) conflict("Business day changed", "FINANCE_BUSINESS_DATE_CHANGED")
        // Refresh only our entity, preserving unrelated callers' managed state in the shared transaction.
        em.find(BusinessDayJpaEntity::class.java, day.id)?.let(em::refresh)
    }

    private fun BusinessDayJpaEntity.domain() =
        BusinessDay(
            id,
            accommodationId,
            businessDate,
            openedAt,
            closedAt,
            closedByActorType?.let { FinanceActorRef(it, requireNotNull(closedByActorId)) },
            note,
        )
}
