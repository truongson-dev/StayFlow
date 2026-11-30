package com.diid.stayflow.agency.adapter.outbound.persistence

import com.diid.stayflow.agency.adapter.outbound.persistence.entity.AgencyAccountJpaEntity
import com.diid.stayflow.agency.adapter.outbound.persistence.mapper.AgencyPersistenceMapper
import com.diid.stayflow.agency.domain.exception.missing
import com.diid.stayflow.agency.domain.model.AgencyAccount
import com.diid.stayflow.agency.domain.port.outbound.AgencyAccountRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType

class JpaAgencyAccountRepository(
    private val em: EntityManager,
    private val mapper: AgencyPersistenceMapper,
) : AgencyAccountRepository {
    private fun row(
        id: String,
        lock: Boolean = false,
    ): AgencyAccountJpaEntity? {
        if (lock) {
            // Account administration and permission changes serialize within the same organization.
            // Always take this lock before any personal account row, including identity lookup.
            em
                .createNativeQuery(
                    "select o.id from agency_organizations o join agency_memberships m on m.organization_id=o.id " +
                        "where m.account_id=:account and m.ended_at is null for update of o",
                    String::class.java,
                ).setParameter("account", id)
                .resultList
        }
        return em
            .find(AgencyAccountJpaEntity::class.java, id, if (lock) LockModeType.PESSIMISTIC_WRITE else LockModeType.NONE)
            ?.also { if (lock) em.refresh(it, LockModeType.PESSIMISTIC_WRITE) }
    }

    override fun find(
        id: String,
        lock: Boolean,
    ) = row(id, lock)?.let(mapper::toDomain)

    override fun findByEmail(email: String) =
        em
            .createQuery("select a from AgencyAccountJpaEntity a where lower(trim(a.email)) = :email", AgencyAccountJpaEntity::class.java)
            .setParameter("email", email)
            .resultList
            .singleOrNull()
            ?.let(mapper::toDomain)

    override fun create(account: AgencyAccount): AgencyAccount {
        em.persist(mapper.toEntity(account))
        em.flush()
        return account
    }

    override fun save(account: AgencyAccount): AgencyAccount {
        val row = row(account.id, true) ?: missing()
        row.name = account.name
        row.email = account.email
        row.phone = account.phone
        row.active = account.active
        row.updatedAt = account.updatedAt
        em.flush()
        return mapper.toDomain(row)
    }
}
