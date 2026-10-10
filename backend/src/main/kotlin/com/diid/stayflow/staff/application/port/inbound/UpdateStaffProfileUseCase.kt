package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.command.UpdateStaffProfileCommand
import com.diid.stayflow.staff.application.result.StaffProfileResult

interface UpdateStaffProfileUseCase {
    fun execute(input: UpdateStaffProfileCommand): StaffProfileResult
}
