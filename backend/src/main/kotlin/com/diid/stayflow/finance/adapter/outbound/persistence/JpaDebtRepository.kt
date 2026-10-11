package com.diid.stayflow.finance.adapter.outbound.persistence

import com.diid.stayflow.finance.adapter.outbound.persistence.entity.DebtJpaEntity
import com.diid.stayflow.finance.adapter.outbound.persistence.entity.DebtSettlementJpaEntity
import com.diid.stayflow.finance.adapter.outbound.persistence.mapper.FinancePersistenceMapper
import com.diid.stayflow.finance.domain.exception.conflict
import com.diid.stayflow.finance.domain.exception.invalidField
import com.diid.stayflow.finance.domain.model.Debt
import com.diid.stayflow.finance.domain.model.DebtContact
import com.diid.stayflow.finance.domain.model.DebtFilter
import com.diid.stayflow.finance.domain.model.DebtKind
import com.diid.stayflow.finance.domain.model.DebtReminderStage
import com.diid.stayflow.finance.domain.model.DebtSettlement
import com.diid.stayflow.finance.domain.model.DebtSource
import com.diid.stayflow.finance.domain.model.DebtStatus
import com.diid.stayflow.finance.domain.model.FinanceAmounts
import com.diid.stayflow.finance.domain.model.FinancePage
import com.diid.stayflow.finance.domain.model.FinanceSlice
import com.diid.stayflow.finance.domain.model.ReceivableParty
import com.diid.stayflow.finance.domain.port.outbound.DebtRepository
import com.diid.stayflow.finance.domain.port.outbound.ReminderCursor
import com.diid.stayflow.finance.domain.port.outbound.RowLock
import jakarta.persistence.EntityManager
import jakarta.persistence.PersistenceException
import java.time.LocalDate

class JpaDebtRepository(
    private val em: EntityManager,
    private val mapper: FinancePersistenceMapper,
) : DebtRepository {
    private val unsettled = listOf(DebtStatus.OPEN.name, DebtStatus.PARTIAL.name)

    override fun find(
        accommodationId: String,
        id: String,
        lock: RowLock,
    ): Debt? =
        em
            .first(
                em
                    .createQuery(
                        "select d from DebtJpaEntity d where d.accommodationId = :scope and d.id = :id",
                        DebtJpaEntity::class.java,
                    ).setParameter("scope", accommodationId)
                    .setParameter("id", id),
                lock,
            )?.let(mapper::domain)

    override fun findActiveBySource(
        accommodationId: String,
        source: DebtSource,
        lock: RowLock,
    ): Debt? =
        em
            .first(
                em
                    .createQuery(
                        "select d from DebtJpaEntity d where d.accommodationId = :scope and d.sourceType = :type " +
                            "and d.sourceId = :id and d.status <> :void",
                        DebtJpaEntity::class.java,
                    ).setParameter("scope", accommodationId)
                    .setParameter("type", source.type)
                    .setParameter("id", source.id)
                    .setParameter("void", DebtStatus.VOID.name),
                lock,
            )?.takeIf { it.status != DebtStatus.VOID.name }
            ?.let(mapper::domain)

    override fun lastCodeSequence(
        accommodationId: String,
        prefix: String,
    ): Int? =
        (
            em
                .createNativeQuery(
                    "select max(cast(substring(code from :start) as integer)) from debts " +
                        "where accommodation_id = :scope and starts_with(code, :prefix) and substring(code from :start) ~ '^[0-9]{1,9}$'",
                ).setParameter("scope", accommodationId)
                .setParameter("prefix", prefix)
                .setParameter("start", prefix.length + 1)
                .singleResult as Number?
        )?.toInt()

    override fun insert(debt: Debt) {
        try {
            em.persist(mapper.entity(debt))
            em.flush()
        } catch (failure: PersistenceException) {
            when (constraintOf(failure)) {
                "debts_supplier_fk" -> invalidField("supplierId", "Supplier not found in this accommodation")
                "debts_source_active" -> conflict("The document already has an active payable")
            }
            throw failure
        }
    }

    override fun update(debt: Debt) {
        em.merge(mapper.entity(debt))
        em.flush()
    }

    override fun list(
        accommodationId: String,
        filter: DebtFilter,
        page: FinancePage,
    ): FinanceSlice<Debt> {
        val predicates = mutableListOf("d.accommodationId = :scope")
        if (filter.kind != null) predicates += "d.kind = :kind"
        if (filter.status != null) predicates += "d.status = :status"
        val query =
            em
                .createQuery(
                    "select d from DebtJpaEntity d where " + predicates.joinToString(" and ") +
                        " order by d.dueDate asc nulls last, d.createdAt desc, d.id desc",
                    DebtJpaEntity::class.java,
                ).setParameter("scope", accommodationId)
        filter.kind?.let { query.setParameter("kind", it.name) }
        filter.status?.let { query.setParameter("status", it.name) }
        return query.slice(page, mapper::domain)
    }

    override fun outstanding(accommodationId: String): List<Debt> =
        em
            .createQuery(
                "select d from DebtJpaEntity d where d.accommodationId = :scope and d.status in :unsettled " +
                    "order by d.dueDate asc nulls last, d.createdAt, d.id",
                DebtJpaEntity::class.java,
            ).setParameter("scope", accommodationId)
            .setParameter("unsettled", unsettled)
            .resultList
            .map(mapper::domain)

    override fun supplierPayables(
        accommodationId: String,
        supplierIds: Set<String>,
    ): Map<String, Long> =
        em
            .createQuery(
                "select d.supplierId, sum(cast(d.total as BigDecimal) - cast(d.settled as BigDecimal)) " +
                    "from DebtJpaEntity d where d.accommodationId = :scope " +
                    "and d.kind = :ap and d.status in :unsettled and d.supplierId in :suppliers group by d.supplierId",
                Array<Any>::class.java,
            ).setParameter("scope", accommodationId)
            .setParameter("ap", DebtKind.AP.name)
            .setParameter("unsettled", unsettled)
            .setParameter("suppliers", supplierIds)
            .resultList
            .associate { it[0] as String to FinanceAmounts.number(it[1] as Number, "payable") }

    override fun receivableParties(
        accommodationId: String,
        search: String?,
        limit: Int,
    ): List<ReceivableParty> =
        em
            .createNativeQuery(RECEIVABLE_PARTIES)
            .setParameter("scope", accommodationId)
            .setParameter("ar", DebtKind.AR.name)
            .setParameter("void", DebtStatus.VOID.name)
            .setParameter("search", search.orEmpty())
            .setParameter("limit", limit)
            .resultList
            .map { row ->
                val columns = row as Array<*>
                ReceivableParty(
                    columns[0] as String,
                    DebtContact(columns[1] as String?, columns[2] as String?, columns[3] as String?),
                    FinanceAmounts.number(columns[4] as Number, "remaining"),
                )
            }

    override fun findSettlementByKey(
        accommodationId: String,
        key: String,
    ): DebtSettlement? =
        em
            .createQuery(
                "select s from DebtSettlementJpaEntity s where s.accommodationId = :scope and s.idempotencyKey = :key",
                DebtSettlementJpaEntity::class.java,
            ).setParameter("scope", accommodationId)
            .setParameter("key", key)
            .resultList
            .firstOrNull()
            ?.let(mapper::domain)

    override fun insertSettlement(settlement: DebtSettlement) {
        em.persist(mapper.entity(settlement))
        em.flush()
    }

    override fun payablesToRemind(
        dueSoonBy: LocalDate,
        overdueBy: LocalDate,
        after: ReminderCursor?,
        limit: Int,
    ): List<Debt> {
        val ids =
            em
                .createNativeQuery(
                    "select id from debts where kind = :ap and status in :unsettled and due_date is not null " +
                        "and ((due_date <= :soonBy and due_soon_reminded_for is distinct from due_date) " +
                        "or (due_date <= :overdueBy and overdue_reminded_for is distinct from due_date)) " +
                        (if (after == null) "" else "and (due_date, id) > (:afterDate, :afterId) ") +
                        "order by due_date, id limit :limit",
                ).setParameter("ap", DebtKind.AP.name)
                .setParameter("unsettled", unsettled)
                .setParameter("soonBy", dueSoonBy)
                .setParameter("overdueBy", overdueBy)
                .setParameter("limit", limit)
                .also { query ->
                    after?.let {
                        query.setParameter("afterDate", it.dueDate)
                        query.setParameter("afterId", it.id)
                    }
                }.resultList
                .map { it as String }
        if (ids.isEmpty()) return emptyList()
        return em
            .createQuery(
                "select d from DebtJpaEntity d where d.id in :ids order by d.dueDate, d.id",
                DebtJpaEntity::class.java,
            ).setParameter("ids", ids)
            .resultList
            .map(mapper::domain)
    }

    override fun claimReminder(
        id: String,
        stage: DebtReminderStage,
        dueDate: LocalDate,
    ): Boolean {
        // An overdue payable no longer needs its day-before reminder, so announcing it closes both stages.
        val (column, assignment) =
            if (stage == DebtReminderStage.DUE_SOON) {
                "due_soon_reminded_for" to "due_soon_reminded_for = due_date"
            } else {
                "overdue_reminded_for" to "overdue_reminded_for = due_date, due_soon_reminded_for = due_date"
            }
        return em
            .createNativeQuery(
                "update debts set $assignment where id = :id and due_date = :dueDate and kind = :ap " +
                    "and status in :unsettled and $column is distinct from due_date",
            ).setParameter("id", id)
            .setParameter("dueDate", dueDate)
            .setParameter("ap", DebtKind.AP.name)
            .setParameter("unsettled", unsettled)
            .executeUpdate() == 1
    }

    private companion object {
        /** Same fold as the audit search: `đ` is the one Vietnamese letter that NFD does not take apart. */
        private fun folded(text: String) = "translate(regexp_replace(normalize(lower($text), NFD), '[\u0300-\u036f]', '', 'g'), 'đ', 'd')"

        /**
         * One party is one name after trim and case folding, accents kept. Its contact is the whole contact of its
         * latest debt that has one, so a later debt without a contact loses nothing and parts of two contacts never
         * mix. Matching on an empty text is true for every name.
         */
        val RECEIVABLE_PARTIES =
            """
            with known as (
                select id, btrim(party_name) as name, lower(normalize(btrim(party_name), NFC)) as party,
                    contact_name, contact_phone, contact_email, total, settled, created_at
                from debts
                where accommodation_id = :scope and kind = :ar and status <> :void
                    and strpos(${folded("party_name")}, ${folded("cast(:search as text)")}) > 0
            ), latest as (
                select distinct on (party) party, name, created_at
                from known order by party, created_at desc, id desc
            ), contact as (
                select distinct on (party) party, contact_name, contact_phone, contact_email
                from known where num_nonnulls(contact_name, contact_phone, contact_email) > 0
                order by party, created_at desc, id desc
            ), owed as (
                select party, sum(cast(total as numeric) - cast(settled as numeric)) as remaining
                from known group by party
            )
            select latest.name, contact.contact_name, contact.contact_phone, contact.contact_email, owed.remaining
            from latest join owed using (party) left join contact using (party)
            order by latest.created_at desc, latest.party
            limit :limit
            """.trimIndent()
    }
}
