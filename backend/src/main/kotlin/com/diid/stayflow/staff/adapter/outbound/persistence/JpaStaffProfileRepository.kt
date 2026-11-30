package com.diid.stayflow.staff.adapter.outbound.persistence

import com.diid.stayflow.staff.adapter.outbound.persistence.entity.StaffProfileJpaEntity
import com.diid.stayflow.staff.adapter.outbound.persistence.mapper.StaffProfilePersistenceMapper
import com.diid.stayflow.staff.adapter.outbound.persistence.mapper.StaffProfileSnapshot
import com.diid.stayflow.staff.domain.exception.conflict
import com.diid.stayflow.staff.domain.model.StaffProfile
import com.diid.stayflow.staff.domain.port.outbound.StaffProfileRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType

class JpaStaffProfileRepository(
    private val em: EntityManager,
    private val mapper: StaffProfilePersistenceMapper,
) : StaffProfileRepository {
    override fun find(
        scope: String,
        id: String,
        lock: Boolean,
    ): StaffProfile? = row(scope, "s.id = :value", id, lock)

    override fun findSnapshot(
        scope: String,
        id: String,
    ): StaffProfile? =
        em
            .createQuery(
                "select new com.diid.stayflow.staff.adapter.outbound.persistence.mapper.StaffProfileSnapshot(s.id,s.accommodationId,s.email,s.name,s.phone,s.active,s.createdAt,s.updatedAt) from StaffProfileJpaEntity s where s.accommodationId = :scope and s.id = :id",
                StaffProfileSnapshot::class.java,
            ).setParameter("scope", scope)
            .setParameter("id", id)
            .resultList
            .firstOrNull()
            ?.let(mapper::toDomain)

    override fun findByEmail(
        email: String,
        lock: Boolean,
    ): StaffProfile? {
        val query =
            em
                .createQuery("select s from StaffProfileJpaEntity s where lower(trim(s.email)) = :email", StaffProfileJpaEntity::class.java)
                .setParameter("email", email)
                .setMaxResults(2)
        if (lock) query.lockMode = LockModeType.PESSIMISTIC_WRITE
        return query.resultList
            .singleOrNull()
            ?.also { if (lock) em.refresh(it, LockModeType.PESSIMISTIC_WRITE) }
            ?.let(mapper::toDomain)
    }

    private fun row(
        scope: String,
        predicate: String,
        value: String,
        lock: Boolean,
    ): StaffProfile? {
        val q =
            em
                .createQuery(
                    "select s from StaffProfileJpaEntity s where s.accommodationId = :scope and $predicate",
                    StaffProfileJpaEntity::class.java,
                ).setParameter("scope", scope)
                .setParameter("value", value)
        if (lock) q.lockMode = LockModeType.PESSIMISTIC_WRITE
        return q.resultList
            .firstOrNull()
            ?.also { if (lock) em.refresh(it, LockModeType.PESSIMISTIC_WRITE) }
            ?.let(mapper::toDomain)
    }

    override fun list(
        scope: String,
        name: String?,
        email: String?,
        active: Boolean?,
        offset: Int,
        limit: Int,
    ): List<StaffProfile> {
        val predicates = mutableListOf("s.accommodationId = :scope")
        if (name != null) predicates += "locate(:name, lower(s.name)) > 0"
        if (email != null) predicates += "locate(:email, lower(s.email)) > 0"
        if (active != null) predicates += "s.active = :active"
        val q =
            em
                .createQuery(
                    "select s from StaffProfileJpaEntity s where " + predicates.joinToString(" and ") + " order by s.createdAt, s.id",
                    StaffProfileJpaEntity::class.java,
                ).setParameter("scope", scope)
        name?.let { q.setParameter("name", it.trim().lowercase(java.util.Locale.ROOT)) }
        email?.let { q.setParameter("email", it.trim().lowercase(java.util.Locale.ROOT)) }
        active?.let { q.setParameter("active", it) }
        return q
            .setFirstResult(offset)
            .setMaxResults(limit)
            .resultList
            .map(mapper::toDomain)
    }

    override fun save(profile: StaffProfile): StaffProfile =
        try {
            val row = em.merge(mapper.toEntity(profile))
            em.flush()
            mapper.toDomain(row)
        } catch (failure: org.hibernate.exception.ConstraintViolationException) {
            if (failure.constraintName in setOf("accommodation_staffs_global_email", "hotel_login_emails_pkey")) {
                conflict("A staff account already uses this email", "STAFF_EMAIL_EXISTS")
            }
            throw failure
        }
}
