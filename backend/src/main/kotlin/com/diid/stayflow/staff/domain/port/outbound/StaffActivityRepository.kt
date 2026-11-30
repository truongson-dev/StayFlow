package com.diid.stayflow.staff.domain.port.outbound

import com.diid.stayflow.staff.domain.model.StaffActivity
import java.time.Instant

interface StaffActivityRepository {
    fun append(activity: StaffActivity)

    fun list(
        scope: String,
        staffId: String?,
        from: Instant?,
        until: Instant?,
        beforeTime: Instant?,
        beforeId: String?,
        limit: Int,
    ): List<StaffActivity>
}
