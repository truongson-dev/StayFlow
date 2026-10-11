package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.command.CloseWorkShiftCommand
import com.diid.stayflow.staff.application.port.inbound.CloseWorkShiftUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.domain.port.outbound.StaffProfileRepository
import com.diid.stayflow.staff.domain.port.outbound.WorkShiftRepository

class CloseWorkShiftService(
    private val work: StaffUnitOfWork,
    private val profiles: StaffProfileRepository,
    private val shifts: WorkShiftRepository,
    private val lifecycle: WorkShiftLifecycle,
) : CloseWorkShiftUseCase {
    override fun execute(input: CloseWorkShiftCommand) =
        context {
            work.execute transaction@{
                profiles.find(input.accommodationId, input.staffId, true) ?: return@transaction null
                val shift = shifts.find(input.accommodationId, input.staffId, input.workShiftId, true) ?: return@transaction null
                if (input.expired && input.now.isBefore(shift.expectedEndAt)) return@transaction shift.contextResult()
                lifecycle.close(shift, input.now, input.expired).contextResult()
            }
        }
}
