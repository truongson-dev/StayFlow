package com.diid.stayflow.authentication.adapter.outbound.persistence

import com.diid.stayflow.authentication.adapter.outbound.persistence.entity.RefreshSessionJpaEntity
import jakarta.persistence.LockModeType
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import java.time.Instant

/** Reads and updates refresh sessions; sign-out or token reuse revokes all sessions in the family. */
interface SpringDataRefreshSessionRepository : JpaRepository<RefreshSessionJpaEntity, String> {
    fun findByRefreshJti(refreshJti: String): RefreshSessionJpaEntity?

    @Query("select min(s.issuedAt) from RefreshSessionJpaEntity s where s.familyId = :familyId")
    fun familyStartedAt(familyId: String): Instant?

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from RefreshSessionJpaEntity s where s.refreshJti = :jti")
    fun findLocked(jti: String): RefreshSessionJpaEntity?

    // Clear cached entities after revocation so later reads see it; database locks remain until transaction end.
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(
        """update RefreshSessionJpaEntity s set s.revokedAt = :now, s.updatedAt = :now
        where s.familyId = :familyId and s.revokedAt is null""",
    )
    fun revokeFamily(
        familyId: String,
        now: Instant,
    ): Int

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(
        """update RefreshSessionJpaEntity s set s.revokedAt = :now, s.updatedAt = :now
        where s.subjectType = :subjectType and s.subjectId = :subjectId and s.revokedAt is null""",
    )
    fun revokeSubject(
        subjectType: String,
        subjectId: String,
        now: Instant,
    ): Int
}
