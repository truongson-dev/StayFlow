package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.command.StartOrResumeWorkShiftCommand
import com.diid.stayflow.staff.application.port.outbound.StaffAudit
import com.diid.stayflow.staff.application.port.outbound.StaffAuditEvent
import com.diid.stayflow.staff.domain.exception.conflict
import com.diid.stayflow.staff.domain.exception.forbidden
import com.diid.stayflow.staff.domain.exception.invalid
import com.diid.stayflow.staff.domain.exception.missing
import com.diid.stayflow.staff.domain.model.StaffActivity
import com.diid.stayflow.staff.domain.model.WorkShift
import com.diid.stayflow.staff.domain.port.outbound.StaffActivityRepository
import com.diid.stayflow.staff.domain.port.outbound.StaffProfileRepository
import com.diid.stayflow.staff.domain.port.outbound.WorkShiftRepository
import java.util.UUID

/** Local workflow shared by staff duty use cases. Caller owns the transaction. */
class WorkShiftStartFlow(
    private val profiles: StaffProfileRepository,
    private val shifts: WorkShiftRepository,
    private val activities: StaffActivityRepository,
    private val lifecycle: WorkShiftLifecycle,
    private val audit: StaffAudit,
    private val subscription: com.diid.stayflow.staff.application.port.outbound.StaffSubscription,
) {
    fun execute(input: StartOrResumeWorkShiftCommand): com.diid.stayflow.staff.application.result.WorkShiftContextResult {
        val staff = profiles.find(input.accommodationId, input.staffId, true) ?: missing()
        if (!staff.active) forbidden()
        subscription.requireAssigned(input.accommodationId)
        val current = shifts.find(input.accommodationId, input.staffId, null, true)
        if (current != null && current.activeAt(input.now)) {
            if (!input.resume || input.durationHours != null ||
                input.durationMinutes != null
            ) {
                conflict("Confirm resuming the existing shift", "STAFF_SHIFT_RESUME_REQUIRED")
            }
            return current.contextResult()
        }
        if (input.resume) conflict("There is no active shift to resume", "STAFF_NO_SHIFT_TO_RESUME")
        if (input.durationHours != null && input.durationMinutes != null) {
            invalid("Specify one shift duration", "STAFF_SHIFT_DURATION_INVALID")
        }
        val shiftId = UUID.randomUUID().toString()
        val newShift =
            if (input.durationMinutes != null) {
                WorkShift.startForMinutes(shiftId, input.accommodationId, input.staffId, input.durationMinutes, input.now)
            } else {
                WorkShift.start(
                    shiftId,
                    input.accommodationId,
                    input.staffId,
                    input.durationHours ?: invalid("Shift duration is required", "STAFF_SHIFT_DURATION_REQUIRED"),
                    input.now,
                )
            }
        if (current != null) lifecycle.close(current, input.now, true)
        val shift = shifts.save(newShift)
        activities.append(
            StaffActivity(
                UUID.randomUUID().toString(),
                shift.accommodationId,
                shift.staffId,
                shift.id,
                "WORK_SHIFT_STARTED",
                "STAFF",
                shift.staffId,
                mapOf("workShiftId" to shift.id),
                input.now,
            ),
        )
        audit.record(
            StaffAuditEvent(
                shift.accommodationId,
                "staff.work_shift.start",
                "STAFF",
                shift.staffId,
                "work_shift",
                shift.id,
                input.now,
                details = mapOf("staffId" to shift.staffId, "expectedEndAt" to shift.expectedEndAt.toString()),
                deduplicationKey = "shift:start:${shift.id}",
            ),
        )
        return shift.contextResult()
    }
}
