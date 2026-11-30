package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.port.outbound.StaffAudit
import com.diid.stayflow.staff.application.port.outbound.StaffAuditEvent
import com.diid.stayflow.staff.domain.model.StaffActivity
import com.diid.stayflow.staff.domain.model.WorkShift
import com.diid.stayflow.staff.domain.port.outbound.StaffActivityRepository
import com.diid.stayflow.staff.domain.port.outbound.WorkShiftRepository
import java.time.Instant
import java.util.UUID

class WorkShiftLifecycle(
    private val shifts: WorkShiftRepository,
    private val activities: StaffActivityRepository,
    private val audit: StaffAudit,
) {
    fun close(
        shift: WorkShift,
        now: Instant,
        expired: Boolean,
    ): WorkShift {
        if (shift.endedAt != null) return shift
        val closed = shifts.save(shift.close(now, expired))
        activities.append(
            StaffActivity(
                UUID.randomUUID().toString(),
                shift.accommodationId,
                shift.staffId,
                shift.id,
                if (closed.endReason ==
                    "EXPIRED"
                ) {
                    "WORK_SHIFT_EXPIRED"
                } else {
                    "WORK_SHIFT_STOPPED"
                },
                "STAFF",
                shift.staffId,
                mapOf("workShiftId" to shift.id),
                closed.endedAt!!,
            ),
        )
        val endedByExpiry = closed.endReason == "EXPIRED"
        audit.record(
            StaffAuditEvent(
                shift.accommodationId,
                if (endedByExpiry) "staff.work_shift.expire" else "staff.work_shift.stop",
                if (endedByExpiry) "SYSTEM" else "STAFF",
                if (endedByExpiry) null else shift.staffId,
                "work_shift",
                shift.id,
                closed.endedAt!!,
                changes = mapOf("endedAt" to mapOf("before" to null, "after" to closed.endedAt.toString())),
                details = mapOf("staffId" to shift.staffId, "endReason" to closed.endReason),
                deduplicationKey = "shift:close:${shift.id}",
            ),
        )
        return closed
    }
}
