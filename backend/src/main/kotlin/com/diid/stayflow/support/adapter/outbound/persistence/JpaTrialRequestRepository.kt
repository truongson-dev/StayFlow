package com.diid.stayflow.support.adapter.outbound.persistence

import com.diid.stayflow.support.adapter.outbound.persistence.entity.TrialRequestJpaEntity
import com.diid.stayflow.support.adapter.outbound.persistence.mapper.TrialRequestPersistenceMapper
import com.diid.stayflow.support.domain.model.TicketSenderType
import com.diid.stayflow.support.domain.model.TrialRequest
import com.diid.stayflow.support.domain.model.TrialRequestFilter
import com.diid.stayflow.support.domain.model.TrialRequestStatus
import com.diid.stayflow.support.domain.port.outbound.TrialRequestRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType

class JpaTrialRequestRepository(
    private val em: EntityManager,
    private val mapper: TrialRequestPersistenceMapper,
) : TrialRequestRepository {
    override fun list(
        filter: TrialRequestFilter,
        offset: Int,
        limit: Int,
    ): List<TrialRequest> {
        val (where, parameters) = criteria(filter)
        val query =
            em.createQuery(
                "select t from TrialRequestJpaEntity t$where order by $STATUS_TIME desc, t.id",
                TrialRequestJpaEntity::class.java,
            )
        parameters.forEach { (key, value) -> query.setParameter(key, value) }
        return query
            .setFirstResult(offset)
            .setMaxResults(limit)
            .resultList
            .map(mapper::request)
    }

    override fun visibleIds(filter: TrialRequestFilter): Set<String> {
        val (where, parameters) = criteria(filter)
        val query = em.createQuery("select t.id from TrialRequestJpaEntity t$where", String::class.java)
        parameters.forEach { (key, value) -> query.setParameter(key, value) }
        return query.resultList.toSet()
    }

    override fun counts(filter: TrialRequestFilter): Map<TrialRequestStatus, Long> {
        val (where, parameters) = criteria(filter.copy(status = null))
        val query = em.createQuery("select t.status, count(t) from TrialRequestJpaEntity t$where group by t.status", Array<Any>::class.java)
        parameters.forEach { (key, value) -> query.setParameter(key, value) }
        return query.resultList.associate { TrialRequestStatus.valueOf(it[0] as String) to (it[1] as Long) }
    }

    private fun criteria(filter: TrialRequestFilter): Pair<String, Map<String, Any>> {
        val clauses = mutableListOf<String>()
        val parameters = mutableMapOf<String, Any>()
        // Visibility is mandatory and shared by rows, counts, search and pagination.
        filter.allowedIds?.let { ids ->
            if (ids.isEmpty()) {
                clauses += "t.status = 'OPEN'"
            } else {
                clauses += "(t.status = 'OPEN' or t.id in :allowedIds)"
                parameters["allowedIds"] = ids
            }
        }
        if (filter.viewer.type == TicketSenderType.AGENCY) {
            clauses += "(t.status = 'OPEN' or t.claimedByAgencyId = :viewerAgencyId)"
            parameters["viewerAgencyId"] = filter.viewer.id
        }
        filter.status?.let {
            clauses += "t.status = :status"
            parameters["status"] = it.name
        }
        filter.claimedByAgencyId?.let {
            clauses += "t.claimedByAgencyId = :claimedByAgencyId"
            parameters["claimedByAgencyId"] = it
        }
        filter.from?.let {
            clauses += "($STATUS_TIME) >= :from"
            parameters["from"] = it
        }
        filter.to?.let {
            clauses += "($STATUS_TIME) < :to"
            parameters["to"] = it
        }
        filter.search?.let {
            // Escape LIKE wildcards: user text is a literal substring, never a pattern.
            parameters["search"] = "%" +
                it
                    .lowercase(java.util.Locale.ROOT)
                    .replace("!", "!!")
                    .replace("%", "!%")
                    .replace("_", "!_") + "%"
            val publicFields =
                listOf(
                    "code",
                    "fullName",
                    "need",
                ).joinToString(" or ") { field -> "lower(t.$field) like :search escape '!'" }
            val contacts = "(lower(t.phone) like :search escape '!' or lower(t.email) like :search escape '!')"
            val visible =
                if (filter.viewer.type == TicketSenderType.ADMIN) {
                    contacts
                } else {
                    parameters["viewer"] = filter.viewer.id
                    "((t.claimedByAgencyId is null or t.claimedByAgencyId = :viewer) and $contacts)"
                }
            clauses += "($publicFields or $visible)"
        }
        return (if (clauses.isEmpty()) "" else " where " + clauses.joinToString(" and ")) to parameters
    }

    override fun find(
        id: String,
        lock: Boolean,
    ) = em
        .find(TrialRequestJpaEntity::class.java, id, if (lock) LockModeType.PESSIMISTIC_WRITE else LockModeType.NONE)
        ?.also { if (lock) em.refresh(it, LockModeType.PESSIMISTIC_WRITE) }
        ?.let(mapper::request)

    override fun save(request: TrialRequest): TrialRequest {
        em.merge(mapper.entity(request))
        em.flush()
        return request
    }

    override fun lockSubmissions() {
        em.createNativeQuery("select 1 from (select pg_advisory_xact_lock(hashtext('support.trial_request.submission'))) l").singleResult
    }

    override fun findActive(
        emailKey: String,
        phoneKey: String,
    ) = em
        .createQuery(
            "select t from TrialRequestJpaEntity t where t.status in :active " +
                "and (lower(t.email) = :email or t.phoneKey = :phone) order by t.createdAt, t.id",
            TrialRequestJpaEntity::class.java,
        ).setParameter("active", ACTIVE)
        .setParameter("email", emailKey)
        .setParameter("phone", phoneKey)
        .setMaxResults(1)
        .resultList
        .firstOrNull()
        ?.let(mapper::request)

    override fun codeExists(code: String) =
        em
            .createQuery("select count(t) from TrialRequestJpaEntity t where t.code = :code", Long::class.javaObjectType)
            .setParameter("code", code)
            .singleResult > 0

    private companion object {
        const val STATUS_TIME =
            "case when t.status = 'OPEN' then t.createdAt " +
                "when t.status = 'CLAIMED' then t.claimedAt else t.updatedAt end"
        val ACTIVE = listOf(TrialRequestStatus.OPEN.name, TrialRequestStatus.CLAIMED.name)
    }
}
