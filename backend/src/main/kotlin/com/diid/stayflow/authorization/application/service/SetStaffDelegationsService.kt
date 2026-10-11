package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.command.ChangeStaffAccessCommand
import com.diid.stayflow.authorization.application.port.inbound.SetStaffDelegationsUseCase
import com.diid.stayflow.authorization.domain.model.StaffAccessAction

class SetStaffDelegationsService(
    private val mutation: StaffAccessMutation,
) : SetStaffDelegationsUseCase {
    override fun execute(command: ChangeStaffAccessCommand) = mutation.execute(command, StaffAccessAction.SET_DELEGATIONS)
}
