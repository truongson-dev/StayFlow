package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.command.ChangeAdminAccessCommand
import com.diid.stayflow.authorization.application.port.inbound.GrantAdminPermissionsUseCase
import com.diid.stayflow.authorization.application.service.mapper.result

class GrantAdminPermissionsService(
    private val flow: AdminAccessWorkflow,
) : GrantAdminPermissionsUseCase {
    override fun execute(command: ChangeAdminAccessCommand) = flow.change(command, "GRANT")
}
