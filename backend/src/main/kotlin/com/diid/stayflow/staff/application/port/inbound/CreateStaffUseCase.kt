package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.command.CreateStaffCommand
import com.diid.stayflow.staff.application.result.StaffProfileResult

fun interface CreateStaffUseCase {
    fun execute(input: CreateStaffCommand): StaffProfileResult
}
