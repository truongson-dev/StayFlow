package com.diid.stayflow.authorization.adapter.outbound.persistence

import com.diid.stayflow.authorization.adapter.outbound.persistence.entity.StaffPermissionId
import com.diid.stayflow.authorization.adapter.outbound.persistence.entity.StaffPermissionJpaEntity
import jakarta.persistence.LockModeType
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import java.time.Instant

interface SpringDataStaffPermissionRepository : JpaRepository<StaffPermissionJpaEntity, StaffPermissionId> {
    fun findAllByStaffIdAndAccommodationId(
        staffId: String,
        accommodationId: String,
    ): List<StaffPermissionJpaEntity>

    @Modifying
    @Query("delete from StaffPermissionJpaEntity a where a.staffId = :staffId and a.accommodationId = :accommodationId")
    fun deleteMemberships(
        staffId: String,
        accommodationId: String,
    ): Int
}
