package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.command.ChangeStaffAccessCommand
import com.diid.stayflow.authorization.application.port.inbound.ApplyStaffRolesUseCase
import com.diid.stayflow.authorization.domain.model.StaffAccessAction

class ApplyStaffRolesService(
    private val mutation: StaffAccessMutation,
) : ApplyStaffRolesUseCase {
    override fun execute(command: ChangeStaffAccessCommand) = mutation.execute(command, StaffAccessAction.APPLY_ROLES)
}
