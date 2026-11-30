package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.command.ChangeAdminAccessCommand
import com.diid.stayflow.authorization.application.port.inbound.SaveAdminPermissionsUseCase
import com.diid.stayflow.authorization.application.service.mapper.result

class SaveAdminPermissionsService(
    private val flow: AdminAccessWorkflow,
) : SaveAdminPermissionsUseCase {
    override fun execute(command: ChangeAdminAccessCommand) = flow.change(command, "REPLACE")
}
