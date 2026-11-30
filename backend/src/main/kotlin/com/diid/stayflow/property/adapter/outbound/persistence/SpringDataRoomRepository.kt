package com.diid.stayflow.property.adapter.outbound.persistence
import com.diid.stayflow.property.adapter.outbound.persistence.entity.RoomJpaEntity
import jakarta.persistence.LockModeType
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Query

interface SpringDataRoomRepository : JpaRepository<RoomJpaEntity, String> {
    fun findByIdAndAccommodationId(
        id: String,
        accommodationId: String,
    ): RoomJpaEntity?

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from RoomJpaEntity a where a.id = :id and a.accommodationId = :scope")
    fun findLocked(
        scope: String,
        id: String,
    ): RoomJpaEntity?

    @Query(
        "select a from RoomJpaEntity a where a.accommodationId = :scope and (:active is null " +
            "or a.isActive = :active) order by a.code, a.id",
    )
    fun listScoped(
        scope: String,
        active: Boolean?,
        pageable: Pageable,
    ): List<RoomJpaEntity>

    fun existsByAccommodationIdAndFloorIdAndIsActiveTrue(
        accommodationId: String,
        floorId: String,
    ): Boolean

    fun existsByAccommodationIdAndRoomTypeIdAndIsActiveTrue(
        accommodationId: String,
        roomTypeId: String,
    ): Boolean

    fun existsByAccommodationIdAndRoomStatusIdAndIsActiveTrue(
        accommodationId: String,
        roomStatusId: String,
    ): Boolean
}
