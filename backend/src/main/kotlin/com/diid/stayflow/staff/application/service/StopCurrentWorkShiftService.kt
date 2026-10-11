package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.command.StopCurrentWorkShiftCommand
import com.diid.stayflow.staff.application.port.inbound.StopCurrentWorkShiftUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.domain.exception.forbidden
import com.diid.stayflow.staff.domain.exception.missing
import com.diid.stayflow.staff.domain.port.outbound.StaffProfileRepository
import com.diid.stayflow.staff.domain.port.outbound.WorkShiftRepository
import java.time.Clock

class StopCurrentWorkShiftService(
    private val work: StaffUnitOfWork,
    private val access: StaffAccess,
    private val profiles: StaffProfileRepository,
    private val shifts: WorkShiftRepository,
    private val lifecycle: WorkShiftLifecycle,
    private val clock: Clock,
) : StopCurrentWorkShiftUseCase {
    override fun execute(input: StopCurrentWorkShiftCommand) =
        work.execute {
            val actor = access.actor()
            if (actor.type != "STAFF" || actor.accommodationId != input.accommodationId) forbidden()
            access.lock(actor)
            profiles.find(input.accommodationId, actor.id, true) ?: missing()
            val shift = shifts.find(input.accommodationId, actor.id, null, true) ?: missing()
            val now = clock.instant()
            val closed = lifecycle.close(shift, now, false)
            closed.contextResult()
        }
}
