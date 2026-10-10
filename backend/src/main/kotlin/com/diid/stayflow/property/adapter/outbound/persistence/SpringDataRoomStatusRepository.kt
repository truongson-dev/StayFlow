package com.diid.stayflow.property.adapter.outbound.persistence
import com.diid.stayflow.property.adapter.outbound.persistence.entity.RoomStatusJpaEntity
import jakarta.persistence.LockModeType
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Query

interface SpringDataRoomStatusRepository : JpaRepository<RoomStatusJpaEntity, String> {
    fun findByIdAndAccommodationId(
        id: String,
        accommodationId: String,
    ): RoomStatusJpaEntity?

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from RoomStatusJpaEntity a where a.id = :id and a.accommodationId = :scope")
    fun findLocked(
        scope: String,
        id: String,
    ): RoomStatusJpaEntity?

    @Query(
        "select a from RoomStatusJpaEntity a where a.accommodationId = :scope and (:active is " +
            "null or a.isActive = :active) order by a.code, a.id",
    )
    fun listScoped(
        scope: String,
        active: Boolean?,
        pageable: Pageable,
    ): List<RoomStatusJpaEntity>
}
