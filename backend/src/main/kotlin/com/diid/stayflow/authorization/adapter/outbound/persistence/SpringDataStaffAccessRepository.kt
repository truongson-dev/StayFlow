package com.diid.stayflow.authorization.adapter.outbound.persistence

import com.diid.stayflow.authorization.adapter.outbound.persistence.entity.StaffAccessJpaEntity
import jakarta.persistence.LockModeType
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Query
import java.time.Instant

interface SpringDataStaffAccessRepository : JpaRepository<StaffAccessJpaEntity, String> {
    fun findByStaffIdAndAccommodationId(
        staffId: String,
        accommodationId: String,
    ): StaffAccessJpaEntity?

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from StaffAccessJpaEntity a where a.staffId = :staffId and a.accommodationId = :accommodationId")
    fun findLocked(
        staffId: String,
        accommodationId: String,
    ): StaffAccessJpaEntity?
}
