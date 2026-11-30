package com.diid.stayflow.property.adapter.outbound.persistence
import com.diid.stayflow.property.adapter.outbound.persistence.entity.AccommodationJpaEntity
import jakarta.persistence.LockModeType
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Query

interface SpringDataAccommodationRepository : JpaRepository<AccommodationJpaEntity, String> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from AccommodationJpaEntity a where a.id = :id")
    fun findLocked(id: String): AccommodationJpaEntity?

    @Query(
        "select a from AccommodationJpaEntity a where a.deletedAt is null and (:ownerId is " +
            "null or a.ownerId = :ownerId) and (:accommodationId is null or a.id = " +
            ":accommodationId) order by a.code, a.id",
    )
    fun listScoped(
        ownerId: String?,
        accommodationId: String?,
        pageable: Pageable,
    ): List<AccommodationJpaEntity>
}
