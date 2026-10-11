package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.command.ChangeStaffStatusCommand
import com.diid.stayflow.staff.application.result.StaffProfileResult

fun interface ChangeStaffStatusUseCase {
    fun execute(input: ChangeStaffStatusCommand): StaffProfileResult
}
