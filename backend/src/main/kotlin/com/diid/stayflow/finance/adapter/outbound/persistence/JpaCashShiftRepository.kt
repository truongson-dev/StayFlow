package com.diid.stayflow.finance.adapter.outbound.persistence

import com.diid.stayflow.finance.adapter.outbound.persistence.entity.CashShiftJpaEntity
import com.diid.stayflow.finance.adapter.outbound.persistence.mapper.FinancePersistenceMapper
import com.diid.stayflow.finance.domain.exception.conflict
import com.diid.stayflow.finance.domain.model.CashShift
import com.diid.stayflow.finance.domain.model.CashShiftFilter
import com.diid.stayflow.finance.domain.model.CashShiftStatus
import com.diid.stayflow.finance.domain.model.CashTally
import com.diid.stayflow.finance.domain.model.FinanceAmounts
import com.diid.stayflow.finance.domain.model.FinancePage
import com.diid.stayflow.finance.domain.model.FinanceSlice
import com.diid.stayflow.finance.domain.port.outbound.CashShiftRepository
import com.diid.stayflow.finance.domain.port.outbound.RowLock
import jakarta.persistence.EntityManager
import jakarta.persistence.PersistenceException
import java.time.Instant
import java.time.LocalDate

class JpaCashShiftRepository(
    private val em: EntityManager,
    private val mapper: FinancePersistenceMapper,
) : CashShiftRepository {
    override fun findOpen(
        accommodationId: String,
        lock: RowLock,
    ): CashShift? =
        em
            .first(
                em
                    .createQuery(
                        "select s from CashShiftJpaEntity s where s.accommodationId = :scope and s.status = :open",
                        CashShiftJpaEntity::class.java,
                    ).setParameter("scope", accommodationId)
                    .setParameter("open", CashShiftStatus.OPEN.name),
                lock,
            )?.takeIf { it.status == CashShiftStatus.OPEN.name }
            ?.let(mapper::domain)

    override fun find(
        accommodationId: String,
        id: String,
        lock: RowLock,
    ): CashShift? =
        em
            .first(
                em
                    .createQuery(
                        "select s from CashShiftJpaEntity s where s.accommodationId = :scope and s.id = :id",
                        CashShiftJpaEntity::class.java,
                    ).setParameter("scope", accommodationId)
                    .setParameter("id", id),
                lock,
            )?.let(mapper::domain)

    override fun lastSequence(
        accommodationId: String,
        businessDate: LocalDate,
    ): Int? =
        em
            .createQuery(
                "select max(s.sequence) from CashShiftJpaEntity s where s.accommodationId = :scope and s.businessDate = :date",
                java.lang.Integer::class.java,
            ).setParameter("scope", accommodationId)
            .setParameter("date", businessDate)
            .singleResult
            ?.toInt()

    override fun insert(shift: CashShift) {
        try {
            em.persist(mapper.entity(shift))
            em.flush()
        } catch (failure: PersistenceException) {
            when (constraintOf(failure)) {
                "cash_shifts_one_open" -> conflict("A cash shift is already open", "FINANCE_SHIFT_ALREADY_OPEN")
                "cash_shifts_u1" -> conflict("Today's cash shift is already closed", "FINANCE_DAILY_SHIFT_ALREADY_CLOSED")
            }
            throw failure
        }
    }

    override fun update(shift: CashShift) {
        em.merge(mapper.entity(shift))
        em.flush()
    }

    override fun list(
        accommodationId: String,
        filter: CashShiftFilter,
        page: FinancePage,
    ): FinanceSlice<CashShift> {
        val predicates = mutableListOf("s.accommodationId = :scope")
        if (filter.status != null) predicates += "s.status = :status"
        if (filter.dates.from != null) predicates += "s.businessDate >= :from"
        if (filter.dates.to != null) predicates += "s.businessDate <= :to"
        val query =
            em
                .createQuery(
                    "select s from CashShiftJpaEntity s where " + predicates.joinToString(" and ") +
                        " order by s.businessDate desc, s.sequence desc, s.id desc",
                    CashShiftJpaEntity::class.java,
                ).setParameter("scope", accommodationId)
        filter.status?.let { query.setParameter("status", it.name) }
        filter.dates.from?.let { query.setParameter("from", it) }
        filter.dates.to?.let { query.setParameter("to", it) }
        return query.slice(page, mapper::domain)
    }

    override fun openAt(
        accommodationId: String,
        at: Instant,
    ): CashShift? =
        em
            .createQuery(
                "select s from CashShiftJpaEntity s where s.accommodationId = :scope and s.openedAt <= :at " +
                    "and (s.closedAt is null or s.closedAt > :at) order by s.openedAt desc, s.id",
                CashShiftJpaEntity::class.java,
            ).setParameter("scope", accommodationId)
            .setParameter("at", at)
            .setMaxResults(1)
            .resultList
            .firstOrNull()
            ?.let(mapper::domain)

    override fun closedBetween(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
    ): List<CashShift> =
        em
            .createQuery(
                "select s from CashShiftJpaEntity s where s.accommodationId = :scope and s.status = :closed " +
                    "and s.businessDate between :from and :to order by s.businessDate, s.sequence, s.id",
                CashShiftJpaEntity::class.java,
            ).setParameter("scope", accommodationId)
            .setParameter("closed", CashShiftStatus.CLOSED.name)
            .setParameter("from", from)
            .setParameter("to", to)
            .resultList
            .map(mapper::domain)

    override fun tallies(
        accommodationId: String,
        shiftIds: Set<String>,
    ): Map<String, CashTally> =
        em
            .createQuery(
                "select e.cashShiftId, " +
                    "coalesce(sum(case when e.method = 'CASH' and e.direction = 'IN' then cast(e.amount as BigDecimal) else 0 end), 0), " +
                    "coalesce(sum(case when e.method = 'CASH' and e.direction = 'OUT' then cast(e.amount as BigDecimal) else 0 end), 0), " +
                    "count(e) from CashEntryJpaEntity e where e.accommodationId = :scope and e.cashShiftId in :ids " +
                    "group by e.cashShiftId",
                Array<Any>::class.java,
            ).setParameter("scope", accommodationId)
            .setParameter("ids", shiftIds)
            .resultList
            .associate { row ->
                row[0] as String to
                    CashTally(
                        FinanceAmounts.number(row[1] as Number, "cashIn"),
                        FinanceAmounts.number(row[2] as Number, "cashOut"),
                        (row[3] as Number).toInt(),
                    )
            }
}
