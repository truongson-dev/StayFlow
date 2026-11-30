package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.command.AppendStaffActivityCommand

fun interface AppendStaffActivityUseCase {
    fun execute(input: AppendStaffActivityCommand): Unit
}
