package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.command.ChangeStaffAccessCommand
import com.diid.stayflow.authorization.application.port.inbound.RequestGrantStaffPermissionsChallengeUseCase
import com.diid.stayflow.authorization.domain.model.StaffAccessAction

class RequestGrantStaffPermissionsChallengeService(
    private val mutation: StaffAccessMutation,
) : RequestGrantStaffPermissionsChallengeUseCase {
    override fun execute(command: ChangeStaffAccessCommand) = mutation.request(command, StaffAccessAction.GRANT_PERMISSIONS)
}
