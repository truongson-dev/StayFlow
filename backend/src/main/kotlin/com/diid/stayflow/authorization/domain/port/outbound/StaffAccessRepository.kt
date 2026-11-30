package com.diid.stayflow.authorization.domain.port.outbound

import com.diid.stayflow.authorization.domain.model.StaffAccess

interface StaffAccessRepository {
    fun find(
        staffId: String,
        accommodationId: String,
        lock: Boolean = false,
    ): StaffAccess?

    fun create(access: StaffAccess)

    fun save(
        access: StaffAccess,
        expectedRevision: Long,
    )
}
