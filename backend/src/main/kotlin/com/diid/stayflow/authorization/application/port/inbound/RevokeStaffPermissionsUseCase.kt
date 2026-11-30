package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.command.ChangeStaffAccessCommand
import com.diid.stayflow.authorization.application.result.StaffAccessResult

fun interface RevokeStaffPermissionsUseCase {
    fun execute(command: ChangeStaffAccessCommand): StaffAccessResult
}
