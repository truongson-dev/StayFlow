package com.diid.stayflow.authorization.adapter.outbound.persistence

import com.diid.stayflow.authorization.adapter.outbound.persistence.entity.AccessChangeJpaEntity
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Query
import java.time.Instant

/** Separate first/cursor and all/target branches keep PostgreSQL parameter types unambiguous. */
interface SpringDataAccessChangeRepository : JpaRepository<AccessChangeJpaEntity, String> {
    @Query("select a from AccessChangeJpaEntity a where a.accommodationId = :scope order by a.occurredAt desc, a.id desc")
    fun firstPage(
        scope: String,
        page: Pageable,
    ): List<AccessChangeJpaEntity>

    @Query(
        "select a from AccessChangeJpaEntity a where a.accommodationId = :scope and " +
            "a.targetStaffId = :staffId order by a.occurredAt desc, a.id desc",
    )
    fun firstPageForStaff(
        scope: String,
        staffId: String,
        page: Pageable,
    ): List<AccessChangeJpaEntity>

    @Query(
        "select a from AccessChangeJpaEntity a where a.accommodationId = :scope and " +
            "(a.occurredAt < :before or (a.occurredAt = :before and a.id < :beforeId)) order by " +
            "a.occurredAt desc, a.id desc",
    )
    fun beforePage(
        scope: String,
        before: Instant,
        beforeId: String,
        page: Pageable,
    ): List<AccessChangeJpaEntity>

    @Query(
        "select a from AccessChangeJpaEntity a where a.accommodationId = :scope and " +
            "a.targetStaffId = :staffId and (a.occurredAt < :before or (a.occurredAt = :before " +
            "and a.id < :beforeId)) order by a.occurredAt desc, a.id desc",
    )
    fun beforePageForStaff(
        scope: String,
        staffId: String,
        before: Instant,
        beforeId: String,
        page: Pageable,
    ): List<AccessChangeJpaEntity>
}
