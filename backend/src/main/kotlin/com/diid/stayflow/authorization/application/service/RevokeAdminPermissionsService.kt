package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.command.ChangeAdminAccessCommand
import com.diid.stayflow.authorization.application.port.inbound.RevokeAdminPermissionsUseCase
import com.diid.stayflow.authorization.application.service.mapper.result

class RevokeAdminPermissionsService(
    private val flow: AdminAccessWorkflow,
) : RevokeAdminPermissionsUseCase {
    override fun execute(command: ChangeAdminAccessCommand) = flow.change(command, "REVOKE")
}
