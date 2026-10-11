package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.command.ChangeStaffAccessCommand
import com.diid.stayflow.authorization.application.port.inbound.RequestApplyStaffRolesChallengeUseCase
import com.diid.stayflow.authorization.domain.model.StaffAccessAction

class RequestApplyStaffRolesChallengeService(
    private val mutation: StaffAccessMutation,
) : RequestApplyStaffRolesChallengeUseCase {
    override fun execute(command: ChangeStaffAccessCommand) = mutation.request(command, StaffAccessAction.APPLY_ROLES)
}
