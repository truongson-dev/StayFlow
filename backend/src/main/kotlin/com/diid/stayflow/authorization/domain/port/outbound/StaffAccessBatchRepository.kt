package com.diid.stayflow.authorization.domain.port.outbound

import com.diid.stayflow.authorization.domain.model.StaffAccess

fun interface StaffAccessBatchRepository {
    fun find(
        accommodationId: String,
        staffIds: Set<String>,
    ): List<StaffAccess>
}
