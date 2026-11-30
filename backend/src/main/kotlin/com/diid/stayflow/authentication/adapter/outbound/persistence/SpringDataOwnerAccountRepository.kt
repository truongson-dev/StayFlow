package com.diid.stayflow.authentication.adapter.outbound.persistence

import com.diid.stayflow.authentication.adapter.outbound.persistence.entity.OwnerAccountJpaEntity
import jakarta.persistence.LockModeType
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Query

/** Owner accounts are not tied to one accommodation; the domain validates account type and scope. */
interface SpringDataOwnerAccountRepository : JpaRepository<OwnerAccountJpaEntity, String> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from OwnerAccountJpaEntity a where a.id = :id")
    fun findLocked(id: String): OwnerAccountJpaEntity?
}
