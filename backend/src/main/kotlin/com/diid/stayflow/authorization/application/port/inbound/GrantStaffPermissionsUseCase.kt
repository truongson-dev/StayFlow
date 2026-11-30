package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.command.ChangeStaffAccessCommand
import com.diid.stayflow.authorization.application.result.StaffAccessResult

fun interface GrantStaffPermissionsUseCase {
    fun execute(command: ChangeStaffAccessCommand): StaffAccessResult
}
