package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.command.AppendStaffActivityCommand
import com.diid.stayflow.staff.application.port.inbound.AppendStaffActivityUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.domain.exception.missing
import com.diid.stayflow.staff.domain.model.StaffActivity
import com.diid.stayflow.staff.domain.port.outbound.StaffActivityRepository
import com.diid.stayflow.staff.domain.port.outbound.StaffProfileRepository
import com.diid.stayflow.staff.domain.port.outbound.WorkShiftRepository
import java.util.UUID

class AppendStaffActivityService(
    private val work: StaffUnitOfWork,
    private val profiles: StaffProfileRepository,
    private val shifts: WorkShiftRepository,
    private val activities: StaffActivityRepository,
) : AppendStaffActivityUseCase {
    override fun execute(input: AppendStaffActivityCommand): Unit =
        context {
            work.execute {
                profiles.find(input.accommodationId, input.staffId) ?: missing()
                val shift = shifts.find(input.accommodationId, input.staffId, input.workShiftId)
                if (input.workShiftId != null && shift == null) missing()
                val link =
                    shift
                        ?.takeIf {
                            !input.occurredAt.isBefore(it.startedAt) && input.occurredAt.isBefore(it.expectedEndAt) &&
                                (it.endedAt == null || !input.occurredAt.isAfter(it.endedAt))
                        }?.id
                activities.append(
                    StaffActivity(
                        UUID.randomUUID().toString(),
                        input.accommodationId,
                        input.staffId,
                        link,
                        input.action,
                        input.targetType,
                        input.targetId,
                        input.details,
                        input.occurredAt,
                    ),
                )
            }
        }
}
