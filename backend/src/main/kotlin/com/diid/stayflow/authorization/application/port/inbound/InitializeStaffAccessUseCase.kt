package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.command.InitializeStaffAccessCommand
import com.diid.stayflow.authorization.application.result.StaffAccessResult

interface InitializeStaffAccessUseCase {
    fun execute(command: InitializeStaffAccessCommand): StaffAccessResult
}
