package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.command.ChangeStaffAccessCommand
import com.diid.stayflow.authorization.application.port.inbound.RequestRevokeStaffPermissionsChallengeUseCase
import com.diid.stayflow.authorization.domain.model.StaffAccessAction

class RequestRevokeStaffPermissionsChallengeService(
    private val mutation: StaffAccessMutation,
) : RequestRevokeStaffPermissionsChallengeUseCase {
    override fun execute(command: ChangeStaffAccessCommand) = mutation.request(command, StaffAccessAction.REVOKE_PERMISSIONS)
}
