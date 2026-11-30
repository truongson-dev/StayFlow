package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.command.ChangeAdminAccessCommand
import com.diid.stayflow.authorization.application.port.inbound.ApplyAdminTemplateUseCase
import com.diid.stayflow.authorization.application.service.mapper.result

class ApplyAdminTemplateService(
    private val flow: AdminAccessWorkflow,
) : ApplyAdminTemplateUseCase {
    override fun execute(command: ChangeAdminAccessCommand) = flow.change(command, "APPLY_TEMPLATE")
}
