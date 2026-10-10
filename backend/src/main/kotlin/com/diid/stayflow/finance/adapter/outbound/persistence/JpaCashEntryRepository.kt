package com.diid.stayflow.finance.adapter.outbound.persistence

import com.diid.stayflow.finance.adapter.outbound.persistence.entity.CashEntryJpaEntity
import com.diid.stayflow.finance.adapter.outbound.persistence.mapper.FinancePersistenceMapper
import com.diid.stayflow.finance.domain.model.BusinessDateRange
import com.diid.stayflow.finance.domain.model.CashDirection
import com.diid.stayflow.finance.domain.model.CashEntry
import com.diid.stayflow.finance.domain.model.CashEntryFilter
import com.diid.stayflow.finance.domain.model.CashEntryRef
import com.diid.stayflow.finance.domain.model.CashEntryStatus
import com.diid.stayflow.finance.domain.model.CashGroup
import com.diid.stayflow.finance.domain.model.CashHourTotal
import com.diid.stayflow.finance.domain.model.CashTotal
import com.diid.stayflow.finance.domain.model.FinanceAmounts
import com.diid.stayflow.finance.domain.model.FinancePage
import com.diid.stayflow.finance.domain.model.FinanceSlice
import com.diid.stayflow.finance.domain.model.PaymentMethod
import com.diid.stayflow.finance.domain.port.outbound.CashEntryRepository
import com.diid.stayflow.finance.domain.port.outbound.RowLock
import jakarta.persistence.EntityManager
import java.time.Instant
import java.time.ZoneId

class JpaCashEntryRepository(
    private val em: EntityManager,
    private val mapper: FinancePersistenceMapper,
) : CashEntryRepository {
    override fun find(
        accommodationId: String,
        id: String,
        lock: RowLock,
    ): CashEntry? =
        em
            .first(
                em
                    .createQuery(
                        "select e from CashEntryJpaEntity e where e.accommodationId = :scope and e.id = :id",
                        CashEntryJpaEntity::class.java,
                    ).setParameter("scope", accommodationId)
                    .setParameter("id", id),
                lock,
            )?.let(mapper::domain)

    override fun findByIdempotencyKey(
        accommodationId: String,
        key: String,
    ): CashEntry? =
        em
            .createQuery(
                "select e from CashEntryJpaEntity e where e.accommodationId = :scope and e.idempotencyKey = :key",
                CashEntryJpaEntity::class.java,
            ).setParameter("scope", accommodationId)
            .setParameter("key", key)
            .resultList
            .firstOrNull()
            ?.let(mapper::domain)

    override fun findByRef(
        accommodationId: String,
        ref: CashEntryRef,
        lock: RowLock,
    ): CashEntry? =
        em
            .first(
                em
                    .createQuery(
                        "select e from CashEntryJpaEntity e where e.accommodationId = :scope and e.refType = :type " +
                            "and e.refId = :id and e.voidOfId is null order by e.createdAt desc, e.id desc",
                        CashEntryJpaEntity::class.java,
                    ).setParameter("scope", accommodationId)
                    .setParameter("type", ref.type.name)
                    .setParameter("id", ref.id),
                lock,
            )?.let(mapper::domain)

    override fun insert(entry: CashEntry) {
        em.persist(mapper.entity(entry))
        em.flush()
    }

    override fun update(entry: CashEntry) {
        em.merge(mapper.entity(entry))
        em.flush()
    }

    override fun list(
        accommodationId: String,
        filter: CashEntryFilter,
        page: FinancePage,
    ): FinanceSlice<CashEntry> {
        val predicates = mutableListOf("e.accommodationId = :scope")
        val parameters = mutableMapOf<String, Any>()
        filters(filter, predicates, parameters)
        val query =
            em
                .createQuery(
                    "select e from CashEntryJpaEntity e where " + predicates.joinToString(" and ") +
                        " order by e.businessDate desc, e.createdAt desc, e.id desc",
                    CashEntryJpaEntity::class.java,
                ).setParameter("scope", accommodationId)
        parameters.forEach { (name, value) -> query.setParameter(name, value) }
        return query.slice(page, mapper::domain)
    }

    private fun filters(
        filter: CashEntryFilter,
        predicates: MutableList<String>,
        parameters: MutableMap<String, Any>,
    ) {
        filter.direction?.let {
            predicates += "e.direction = :direction"
            parameters["direction"] = it.name
        }
        filter.group?.let {
            predicates += "e.groupCode = :group"
            parameters["group"] = it.name
        }
        filter.method?.let {
            predicates += "e.method = :method"
            parameters["method"] = it.name
        }
        filter.shiftId?.let {
            predicates += "e.cashShiftId = :shift"
            parameters["shift"] = it
        }
        dates(filter.dates, predicates, parameters)
    }

    override fun totals(
        accommodationId: String,
        filter: CashEntryFilter,
        withoutVoided: Boolean,
    ): List<CashTotal> {
        val predicates = mutableListOf("e.accommodationId = :scope")
        val parameters = mutableMapOf<String, Any>()
        filters(filter, predicates, parameters)
        if (withoutVoided) {
            // A same-date correction cancels in place. A later-date reversal must leave the original day's
            // receipt visible and appear as an outflow on its own date, including after accounting close.
            // A shift-filtered view must retain corrections posted in another shift, even on the same date.
            // Otherwise its totals disagree with the drawer tally and the immutable shift close.
            val reversalOutsideScope =
                if (filter.shiftId ==
                    null
                ) {
                    "r.businessDate<>e.businessDate"
                } else {
                    "(r.businessDate<>e.businessDate or r.cashShiftId is null or r.cashShiftId<>e.cashShiftId)"
                }
            val originalOutsideScope =
                if (filter.shiftId ==
                    null
                ) {
                    "o.businessDate<>e.businessDate"
                } else {
                    "(o.businessDate<>e.businessDate or o.cashShiftId is null or o.cashShiftId<>e.cashShiftId)"
                }
            predicates += "(e.status <> :void or exists (select r.id from CashEntryJpaEntity r " +
                "where r.accommodationId=e.accommodationId and r.voidOfId=e.id and $reversalOutsideScope))"
            predicates += "(e.voidOfId is null or exists (select o.id from CashEntryJpaEntity o " +
                "where o.accommodationId=e.accommodationId and o.id=e.voidOfId and $originalOutsideScope))"
            parameters["void"] = CashEntryStatus.VOID.name
        }
        val keys = "e.direction, e.groupCode, e.method"
        val query =
            em
                .createQuery(
                    "select $keys, sum(cast(e.amount as BigDecimal)), count(e) from CashEntryJpaEntity e where " +
                        predicates.joinToString(" and ") +
                        " group by $keys order by $keys",
                    Array<Any>::class.java,
                ).setParameter("scope", accommodationId)
        parameters.forEach { (name, value) -> query.setParameter(name, value) }
        return query.resultList.map { row ->
            CashTotal(
                CashDirection.valueOf(row[0] as String),
                CashGroup.valueOf(row[1] as String),
                PaymentMethod.valueOf(row[2] as String),
                FinanceAmounts.number(row[3] as Number, "amount"),
                (row[4] as Number).toLong(),
            )
        }
    }

    override fun hourlyTotals(
        accommodationId: String,
        zone: ZoneId,
        from: Instant,
        until: Instant,
    ): List<CashHourTotal> {
        val rows =
            em
                .createNativeQuery(
                    // The hour is cut in the accommodation's zone; its first instant is read back as epoch seconds.
                    "select cast(extract(epoch from date_trunc('hour', e.created_at, :zone)) as bigint), " +
                        "e.direction, e.group_code, e.method, cast(sum(e.amount) as bigint), count(*) from cash_entries e " +
                        "where e.accommodation_id = :scope and e.created_at >= :from and e.created_at < :until " +
                        "and (e.status <> 'VOID' or not exists (select 1 from cash_entries r " +
                        "where r.accommodation_id = e.accommodation_id and r.void_of_id = e.id " +
                        "and r.created_at >= :from and r.created_at < :until)) " +
                        "and (e.void_of_id is null or not exists (select 1 from cash_entries o " +
                        "where o.accommodation_id = e.accommodation_id and o.id = e.void_of_id " +
                        "and o.created_at >= :from and o.created_at < :until)) " +
                        "group by 1, e.direction, e.group_code, e.method order by 1, e.direction, e.group_code, e.method",
                ).setParameter("zone", zone.id)
                .setParameter("scope", accommodationId)
                .setParameter("from", from)
                .setParameter("until", until)
                .resultList
        return rows.map { result ->
            // A native query without a result class gives each row as its columns.
            val row = result as Array<*>
            CashHourTotal(
                Instant.ofEpochSecond((row[0] as Number).toLong()),
                CashDirection.valueOf(row[1] as String),
                CashGroup.valueOf(row[2] as String),
                PaymentMethod.valueOf(row[3] as String),
                FinanceAmounts.number(row[4] as Number, "amount"),
                (row[5] as Number).toLong(),
            )
        }
    }

    private fun dates(
        range: BusinessDateRange,
        predicates: MutableList<String>,
        parameters: MutableMap<String, Any>,
    ) {
        range.from?.let {
            predicates += "e.businessDate >= :from"
            parameters["from"] = it
        }
        range.to?.let {
            predicates += "e.businessDate <= :to"
            parameters["to"] = it
        }
    }
}
