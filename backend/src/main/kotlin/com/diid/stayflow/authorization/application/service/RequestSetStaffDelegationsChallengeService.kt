package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.command.ChangeStaffAccessCommand
import com.diid.stayflow.authorization.application.port.inbound.RequestSetStaffDelegationsChallengeUseCase
import com.diid.stayflow.authorization.domain.model.StaffAccessAction

class RequestSetStaffDelegationsChallengeService(
    private val mutation: StaffAccessMutation,
) : RequestSetStaffDelegationsChallengeUseCase {
    override fun execute(command: ChangeStaffAccessCommand) = mutation.request(command, StaffAccessAction.SET_DELEGATIONS)
}
