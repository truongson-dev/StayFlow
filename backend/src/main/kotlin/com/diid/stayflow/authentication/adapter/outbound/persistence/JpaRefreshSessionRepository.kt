package com.diid.stayflow.authentication.adapter.outbound.persistence

import com.diid.stayflow.authentication.adapter.outbound.persistence.entity.RefreshSessionJpaEntity
import com.diid.stayflow.authentication.adapter.outbound.persistence.mapper.RefreshSessionPersistenceMapper
import com.diid.stayflow.authentication.domain.model.RefreshSession
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.port.outbound.RefreshSessionRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType
import java.time.Instant

/**
 * Stores refresh sessions; domain and application code handle rotation and token reuse.
 * Reload locked rows because an earlier session read may be stale after waiting for the account lock.
 */
class JpaRefreshSessionRepository(
    private val repository: SpringDataRefreshSessionRepository,
    private val mapper: RefreshSessionPersistenceMapper,
    private val entityManager: EntityManager,
) : RefreshSessionRepository {
    override fun findByJti(
        jti: String,
        lock: Boolean,
    ): RefreshSession? =
        (if (lock) repository.findLocked(jti) else repository.findByRefreshJti(jti))
            ?.also { if (lock) entityManager.refresh(it, LockModeType.PESSIMISTIC_WRITE) }
            ?.let(mapper::toDomain)

    override fun findById(id: String): RefreshSession? = repository.findById(id).orElse(null)?.let(mapper::toDomain)

    override fun currentInFamily(
        familyId: String,
        lock: Boolean,
    ): RefreshSession? {
        val query =
            entityManager
                .createQuery(
                    "select s from RefreshSessionJpaEntity s where s.familyId = :family and s.rotatedAt is null and s.revokedAt is null",
                    RefreshSessionJpaEntity::class.java,
                ).setParameter("family", familyId)
                .setMaxResults(2)
        if (lock) query.lockMode = LockModeType.PESSIMISTIC_WRITE
        return query.resultList
            .singleOrNull()
            ?.also {
                if (lock) entityManager.refresh(it, LockModeType.PESSIMISTIC_WRITE)
            }?.let(mapper::toDomain)
    }

    override fun save(session: RefreshSession) {
        repository.saveAndFlush(mapper.toEntity(session))
    }

    override fun familyStartedAt(familyId: String): Instant? = repository.familyStartedAt(familyId)

    override fun revokeFamily(
        familyId: String,
        now: Instant,
    ) {
        repository.revokeFamily(familyId, now)
    }

    override fun revokeSubject(
        subject: Subject,
        now: Instant,
    ) {
        repository.revokeSubject(subject.type.name, subject.id, now)
    }
}
