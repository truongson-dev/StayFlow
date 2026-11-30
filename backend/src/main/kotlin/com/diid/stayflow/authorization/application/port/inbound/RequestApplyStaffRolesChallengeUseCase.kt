package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.command.ChangeStaffAccessCommand
import com.diid.stayflow.authorization.application.port.outbound.ActionChallengeResult

fun interface RequestApplyStaffRolesChallengeUseCase {
    fun execute(command: ChangeStaffAccessCommand): ActionChallengeResult
}
