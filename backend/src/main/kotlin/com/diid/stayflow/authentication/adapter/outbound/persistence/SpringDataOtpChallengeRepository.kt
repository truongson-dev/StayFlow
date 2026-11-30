package com.diid.stayflow.authentication.adapter.outbound.persistence

import com.diid.stayflow.authentication.adapter.outbound.persistence.entity.OtpChallengeJpaEntity
import jakarta.persistence.LockModeType
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import java.time.Instant

/** Finds OTPs by subject and purpose; invalidation writes a decision already made by the use case. */
interface SpringDataOtpChallengeRepository : JpaRepository<OtpChallengeJpaEntity, String> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from OtpChallengeJpaEntity c where c.id = :id")
    fun findLocked(id: String): OtpChallengeJpaEntity?

    fun findFirstBySubjectTypeAndSubjectIdAndPurposeAndScopeOperationAndScopeTargetIdOrderByCreatedAtDescIdDesc(
        subjectType: String,
        subjectId: String,
        purpose: String,
        scopeOperation: String,
        scopeTargetId: String,
    ): OtpChallengeJpaEntity?

    // Account-first locking in the use case serializes issuance; bulk writes clear stale cached challenges.
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(
        """update OtpChallengeJpaEntity c set c.invalidatedAt = :now, c.updatedAt = :now
        where c.subjectType = :subjectType and c.subjectId = :subjectId and c.purpose = :purpose
        and c.scopeOperation = :operation and c.scopeTargetId = :targetId
        and c.consumedAt is null and c.invalidatedAt is null""",
    )
    fun invalidateScope(
        subjectType: String,
        subjectId: String,
        purpose: String,
        operation: String,
        targetId: String,
        now: Instant,
    ): Int

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(
        """update OtpChallengeJpaEntity c set c.invalidatedAt = :now, c.updatedAt = :now
        where c.subjectType = :subjectType and c.subjectId = :subjectId and c.purpose = :purpose
        and c.consumedAt is null and c.invalidatedAt is null""",
    )
    fun invalidate(
        subjectType: String,
        subjectId: String,
        purpose: String,
        now: Instant,
    ): Int
}
