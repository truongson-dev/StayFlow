package com.diid.stayflow.support.adapter.outbound.persistence

import com.diid.stayflow.support.adapter.outbound.persistence.entity.SupportMessageJpaEntity
import com.diid.stayflow.support.adapter.outbound.persistence.entity.SupportTicketJpaEntity
import com.diid.stayflow.support.adapter.outbound.persistence.mapper.SupportPersistenceMapper
import com.diid.stayflow.support.domain.model.HandlingParty
import com.diid.stayflow.support.domain.model.SupportMessageVisibility
import com.diid.stayflow.support.domain.model.SupportTicket
import com.diid.stayflow.support.domain.model.SupportTicketMessage
import com.diid.stayflow.support.domain.model.TicketStatus
import com.diid.stayflow.support.domain.port.outbound.SupportTicketRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType

class JpaSupportTicketRepository(
    private val em: EntityManager,
    private val mapper: SupportPersistenceMapper,
) : SupportTicketRepository {
    override fun inbox(
        scopes: Set<String>?,
        handlingParty: HandlingParty?,
        offset: Int,
        limit: Int,
    ): List<SupportTicket> {
        if (scopes?.isEmpty() == true) return emptyList()
        val predicates = mutableListOf<String>()
        if (scopes != null) predicates += "t.accommodationId in :scopes"
        if (handlingParty != null) predicates += "t.handlingParty = :party"
        val query =
            em.createQuery(
                "select t from SupportTicketJpaEntity t" + (
                    if (predicates.isEmpty()) {
                        ""
                    } else {
                        " where " +
                            predicates.joinToString(
                                " and ",
                            )
                    }
                ) +
                    " order by t.createdAt desc, t.id",
                SupportTicketJpaEntity::class.java,
            )
        if (scopes != null) query.setParameter("scopes", scopes)
        if (handlingParty != null) query.setParameter("party", handlingParty.name)
        return query
            .setFirstResult(offset)
            .setMaxResults(limit)
            .resultList
            .map(mapper::ticket)
    }

    override fun countOpen(
        scopes: Set<String>?,
        handlingParty: HandlingParty?,
    ): Long {
        if (scopes?.isEmpty() == true) return 0
        val predicates = mutableListOf("t.status <> :done")
        if (scopes != null) predicates += "t.accommodationId in :scopes"
        if (handlingParty != null) predicates += "t.handlingParty = :party"
        val query =
            em
                .createQuery(
                    "select count(t) from SupportTicketJpaEntity t where " + predicates.joinToString(" and "),
                    Long::class.javaObjectType,
                ).setParameter("done", TicketStatus.COMPLETED.name)
        if (scopes != null) query.setParameter("scopes", scopes)
        if (handlingParty != null) query.setParameter("party", handlingParty.name)
        return query.singleResult
    }

    override fun find(
        id: String,
        lock: Boolean,
    ) = em
        .find(SupportTicketJpaEntity::class.java, id, if (lock) LockModeType.PESSIMISTIC_WRITE else LockModeType.NONE)
        ?.also { if (lock) em.refresh(it, LockModeType.PESSIMISTIC_WRITE) }
        ?.let(mapper::ticket)

    override fun list(
        accommodationId: String,
        offset: Int,
        limit: Int,
    ) = em
        .createQuery(
            "select t from SupportTicketJpaEntity t where t.accommodationId = :scope order by t.createdAt desc, t.id",
            SupportTicketJpaEntity::class.java,
        ).setParameter("scope", accommodationId)
        .setFirstResult(offset)
        .setMaxResults(limit)
        .resultList
        .map(mapper::ticket)

    override fun listAgency(
        agencyId: String?,
        offset: Int,
        limit: Int,
    ): List<SupportTicket> {
        val query =
            em.createQuery(
                "select t from SupportTicketJpaEntity t where t.agencyId is not null" +
                    (if (agencyId == null) "" else " and t.agencyId = :agency") +
                    " order by t.createdAt desc, t.id",
                SupportTicketJpaEntity::class.java,
            )
        if (agencyId != null) query.setParameter("agency", agencyId)
        return query
            .setFirstResult(offset)
            .setMaxResults(limit)
            .resultList
            .map(mapper::ticket)
    }

    override fun nextCodeSequence(
        scopeId: String,
        agency: Boolean,
        prefix: String,
    ): Int {
        val column = if (agency) "agency_id" else "accommodation_id"
        em
            .createNativeQuery("select 1 from (select pg_advisory_xact_lock(hashtext(:scope), hashtext(:key))) l")
            .setParameter("scope", "support.ticket.code.$column.$scopeId")
            .setParameter("key", prefix)
            .singleResult
        // Only <prefix><digits> codes count; the prefix is generated from [A-Z0-9-], so it is literal in the expression.
        val last =
            em
                .createNativeQuery(
                    "select coalesce(max(cast(substring(code from :start) as integer)), 0) from support_tickets " +
                        "where $column = :scope and code ~ :pattern",
                ).setParameter("start", prefix.length + 1)
                .setParameter("scope", scopeId)
                .setParameter("pattern", "^$prefix[0-9]{1,9}$")
                .singleResult as Number
        return last.toInt() + 1
    }

    override fun save(ticket: SupportTicket): SupportTicket {
        em.merge(mapper.entity(ticket))
        em.flush()
        return ticket
    }

    override fun messages(
        ticketId: String,
        offset: Int,
        limit: Int,
        visibility: SupportMessageVisibility,
    ) = em
        .createQuery(
            "select m from SupportMessageJpaEntity m where m.ticketId = :ticket and m.audience = :audience " +
                (
                    if (visibility.agencyOrganizationId ==
                        null
                    ) {
                        "and m.agencyOrganizationId is null "
                    } else {
                        "and m.agencyOrganizationId = :agency "
                    }
                ) +
                "order by m.createdAt, m.id",
            SupportMessageJpaEntity::class.java,
        ).setParameter("ticket", ticketId)
        .setParameter("audience", visibility.audience.name)
        .also { if (visibility.agencyOrganizationId != null) it.setParameter("agency", visibility.agencyOrganizationId) }
        .setFirstResult(offset)
        .setMaxResults(limit)
        .resultList
        .map(mapper::message)

    override fun message(id: String) = em.find(SupportMessageJpaEntity::class.java, id)?.let(mapper::message)

    override fun append(message: SupportTicketMessage): SupportTicketMessage {
        em.persist(mapper.entity(message))
        em.flush()
        return message
    }
}
