package com.diid.stayflow.authorization.adapter.outbound.persistence

import com.diid.stayflow.authorization.adapter.outbound.persistence.entity.StaffDelegationId
import com.diid.stayflow.authorization.adapter.outbound.persistence.entity.StaffDelegationJpaEntity
import jakarta.persistence.LockModeType
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import java.time.Instant

interface SpringDataStaffDelegationRepository : JpaRepository<StaffDelegationJpaEntity, StaffDelegationId> {
    fun findAllByStaffIdAndAccommodationId(
        staffId: String,
        accommodationId: String,
    ): List<StaffDelegationJpaEntity>

    @Modifying
    @Query("delete from StaffDelegationJpaEntity a where a.staffId = :staffId and a.accommodationId = :accommodationId")
    fun deleteMemberships(
        staffId: String,
        accommodationId: String,
    ): Int
}
