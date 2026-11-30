package com.diid.stayflow.authentication.adapter.outbound.persistence

import com.diid.stayflow.authentication.domain.port.outbound.OwnerAccountStatusRepository
import java.time.Instant

class JpaOwnerAccountStatusRepository(
    private val owners: SpringDataOwnerAccountRepository,
) : OwnerAccountStatusRepository {
    override fun update(
        ownerId: String,
        active: Boolean,
        now: Instant,
    ) {
        val row = owners.findById(ownerId).orElseThrow()
        row.active = active
        row.updatedAt = now
        owners.saveAndFlush(row)
    }
}
