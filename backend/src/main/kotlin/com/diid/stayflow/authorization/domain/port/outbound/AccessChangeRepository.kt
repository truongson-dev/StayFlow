package com.diid.stayflow.authorization.domain.port.outbound

import com.diid.stayflow.authorization.domain.model.AccessChange
import java.time.Instant

interface AccessChangeRepository {
    fun append(change: AccessChange)

    fun findPage(
        accommodationId: String,
        staffId: String?,
        before: Instant?,
        beforeId: String?,
        limit: Int,
    ): List<AccessChange>
}
