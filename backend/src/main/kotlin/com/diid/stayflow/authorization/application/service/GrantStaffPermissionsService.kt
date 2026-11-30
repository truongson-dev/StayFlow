package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.command.ChangeStaffAccessCommand
import com.diid.stayflow.authorization.application.port.inbound.GrantStaffPermissionsUseCase
import com.diid.stayflow.authorization.domain.model.StaffAccessAction

class GrantStaffPermissionsService(
    private val mutation: StaffAccessMutation,
) : GrantStaffPermissionsUseCase {
    override fun execute(command: ChangeStaffAccessCommand) = mutation.execute(command, StaffAccessAction.GRANT_PERMISSIONS)
}
