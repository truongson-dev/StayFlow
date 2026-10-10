package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.command.StartOrResumeWorkShiftCommand
import com.diid.stayflow.staff.application.port.inbound.StartOrResumeWorkShiftUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork

/** Public cross-context port translates local failures; self-duty uses the same local flow directly. */
class StartOrResumeWorkShiftService(
    private val work: StaffUnitOfWork,
    private val flow: WorkShiftStartFlow,
) : StartOrResumeWorkShiftUseCase {
    override fun execute(input: StartOrResumeWorkShiftCommand) = context { work.execute { flow.execute(input) } }
}
