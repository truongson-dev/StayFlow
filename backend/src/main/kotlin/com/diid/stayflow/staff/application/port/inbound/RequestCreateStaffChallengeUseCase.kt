package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.command.CreateStaffCommand
import com.diid.stayflow.staff.application.result.StaffChallengeResult

fun interface RequestCreateStaffChallengeUseCase {
    fun execute(input: CreateStaffCommand): StaffChallengeResult
}
