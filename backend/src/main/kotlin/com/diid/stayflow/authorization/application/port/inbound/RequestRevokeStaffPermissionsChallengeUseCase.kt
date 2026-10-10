package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.command.ChangeStaffAccessCommand
import com.diid.stayflow.authorization.application.port.outbound.ActionChallengeResult

fun interface RequestRevokeStaffPermissionsChallengeUseCase {
    fun execute(command: ChangeStaffAccessCommand): ActionChallengeResult
}
