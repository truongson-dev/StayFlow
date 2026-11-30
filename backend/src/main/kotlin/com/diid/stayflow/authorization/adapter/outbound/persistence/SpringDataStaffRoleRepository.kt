package com.diid.stayflow.authorization.adapter.outbound.persistence

import com.diid.stayflow.authorization.adapter.outbound.persistence.entity.StaffRoleId
import com.diid.stayflow.authorization.adapter.outbound.persistence.entity.StaffRoleJpaEntity
import jakarta.persistence.LockModeType
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import java.time.Instant

interface SpringDataStaffRoleRepository : JpaRepository<StaffRoleJpaEntity, StaffRoleId> {
    fun findAllByStaffIdAndAccommodationId(
        staffId: String,
        accommodationId: String,
    ): List<StaffRoleJpaEntity>

    @Modifying
    @Query("delete from StaffRoleJpaEntity a where a.staffId = :staffId and a.accommodationId = :accommodationId")
    fun deleteMemberships(
        staffId: String,
        accommodationId: String,
    ): Int
}
