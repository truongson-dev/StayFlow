package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.command.ExtendCurrentWorkShiftCommand
import com.diid.stayflow.staff.application.port.inbound.ExtendCurrentWorkShiftUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffAudit
import com.diid.stayflow.staff.application.port.outbound.StaffAuditEvent
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.domain.exception.conflict
import com.diid.stayflow.staff.domain.exception.forbidden
import com.diid.stayflow.staff.domain.exception.missing
import com.diid.stayflow.staff.domain.model.StaffActivity
import com.diid.stayflow.staff.domain.port.outbound.StaffActivityRepository
import com.diid.stayflow.staff.domain.port.outbound.StaffProfileRepository
import com.diid.stayflow.staff.domain.port.outbound.WorkShiftRepository
import java.time.Clock
import java.time.temporal.ChronoUnit
import java.util.UUID

/** The staff member takes overtime on their own running shift; the session picks up the new end on its next refresh. */
class ExtendCurrentWorkShiftService(
    private val work: StaffUnitOfWork,
    private val access: StaffAccess,
    private val profiles: StaffProfileRepository,
    private val shifts: WorkShiftRepository,
    private val activities: StaffActivityRepository,
    private val clock: Clock,
    private val audit: StaffAudit,
    private val subscription: com.diid.stayflow.staff.application.port.outbound.StaffSubscription,
) : ExtendCurrentWorkShiftUseCase {
    override fun execute(input: ExtendCurrentWorkShiftCommand) =
        work.execute {
            val actor = access.actor()
            if (actor.type != "STAFF" || actor.accommodationId != input.accommodationId) forbidden()
            access.lock(actor)
            profiles.find(input.accommodationId, actor.id, true) ?: missing()
            subscription.requireAssigned(input.accommodationId)
            val shift =
                shifts.find(input.accommodationId, actor.id, null, true) ?: conflict("Shift is not active", "STAFF_SHIFT_NOT_ACTIVE")
            // Clients keep the end at millisecond precision; the stored end has microseconds.
            if (shift.expectedEndAt.truncatedTo(ChronoUnit.MILLIS) != input.expectedEndAt.truncatedTo(ChronoUnit.MILLIS)) {
                conflict("Shift end changed; reload before extending", "STAFF_SHIFT_STALE")
            }
            val now = clock.instant()
            val extended = shifts.save(shift.extend(input.minutes, now))
            activities.append(
                StaffActivity(
                    UUID.randomUUID().toString(),
                    shift.accommodationId,
                    shift.staffId,
                    shift.id,
                    "WORK_SHIFT_EXTENDED",
                    "STAFF",
                    shift.staffId,
                    mapOf(
                        "workShiftId" to shift.id,
                        "minutes" to input.minutes.toString(),
                        "previousEndAt" to shift.expectedEndAt.toString(),
                        "expectedEndAt" to extended.expectedEndAt.toString(),
                    ),
                    extended.updatedAt,
                ),
            )
            audit.record(
                StaffAuditEvent(
                    shift.accommodationId,
                    "staff.work_shift.extend",
                    actor.type,
                    actor.id,
                    "work_shift",
                    shift.id,
                    extended.updatedAt,
                    changes =
                        mapOf(
                            "expectedEndAt" to
                                mapOf("before" to shift.expectedEndAt.toString(), "after" to extended.expectedEndAt.toString()),
                        ),
                    details = mapOf("staffId" to shift.staffId, "minutes" to input.minutes),
                ),
            )
            extended.contextResult()
        }
}
