package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.command.ChangeStaffAccessCommand
import com.diid.stayflow.authorization.application.port.inbound.RevokeStaffPermissionsUseCase
import com.diid.stayflow.authorization.domain.model.StaffAccessAction

class RevokeStaffPermissionsService(
    private val mutation: StaffAccessMutation,
) : RevokeStaffPermissionsUseCase {
    override fun execute(command: ChangeStaffAccessCommand) = mutation.execute(command, StaffAccessAction.REVOKE_PERMISSIONS)
}
