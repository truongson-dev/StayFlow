package com.diid.stayflow.property.adapter.outbound.persistence
import com.diid.stayflow.property.adapter.outbound.persistence.entity.RoomTypeJpaEntity
import jakarta.persistence.LockModeType
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Query

interface SpringDataRoomTypeRepository : JpaRepository<RoomTypeJpaEntity, String> {
    fun findByIdAndAccommodationId(
        id: String,
        accommodationId: String,
    ): RoomTypeJpaEntity?

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from RoomTypeJpaEntity a where a.id = :id and a.accommodationId = :scope")
    fun findLocked(
        scope: String,
        id: String,
    ): RoomTypeJpaEntity?

    @Query(
        "select a from RoomTypeJpaEntity a where a.accommodationId = :scope and (:active is " +
            "null or a.isActive = :active) order by a.code, a.id",
    )
    fun listScoped(
        scope: String,
        active: Boolean?,
        pageable: Pageable,
    ): List<RoomTypeJpaEntity>
}
