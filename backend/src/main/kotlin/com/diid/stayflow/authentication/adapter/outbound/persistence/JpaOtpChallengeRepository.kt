package com.diid.stayflow.authentication.adapter.outbound.persistence

import com.diid.stayflow.authentication.adapter.outbound.persistence.mapper.OtpChallengePersistenceMapper
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.model.OtpChallenge
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.VerificationScope
import com.diid.stayflow.authentication.domain.port.outbound.OtpChallengeRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType
import java.time.Instant

/**
 * Reads and writes OTP state within the use case transaction.
 * The domain decides when to count attempts, consume or invalidate; this adapter writes that state.
 */
class JpaOtpChallengeRepository(
    private val repository: SpringDataOtpChallengeRepository,
    private val mapper: OtpChallengePersistenceMapper,
    private val entityManager: EntityManager,
) : OtpChallengeRepository {
    override fun save(challenge: OtpChallenge) {
        repository.saveAndFlush(mapper.toEntity(challenge))
    }

    override fun find(
        id: String,
        lock: Boolean,
    ): OtpChallenge? =
        (if (lock) repository.findLocked(id) else repository.findById(id).orElse(null))
            ?.also { if (lock) entityManager.refresh(it, LockModeType.PESSIMISTIC_WRITE) }
            ?.let(mapper::toDomain)

    override fun latest(
        subject: Subject,
        purpose: ChallengePurpose,
        scope: VerificationScope,
    ): OtpChallenge? =
        repository
            .findFirstBySubjectTypeAndSubjectIdAndPurposeAndScopeOperationAndScopeTargetIdOrderByCreatedAtDescIdDesc(
                subject.type.name,
                subject.id,
                purpose.name,
                scope.operation,
                scope.targetId,
            )?.let(mapper::toDomain)

    override fun invalidateScope(
        subject: Subject,
        purpose: ChallengePurpose,
        scope: VerificationScope,
        now: Instant,
    ) {
        repository.invalidateScope(subject.type.name, subject.id, purpose.name, scope.operation, scope.targetId, now)
    }

    override fun invalidate(
        subject: Subject,
        purpose: ChallengePurpose,
        now: Instant,
    ) {
        repository.invalidate(subject.type.name, subject.id, purpose.name, now)
    }
}
