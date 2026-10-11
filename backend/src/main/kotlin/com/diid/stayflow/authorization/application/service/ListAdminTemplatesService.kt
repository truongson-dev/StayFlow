package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.ListAdminTemplatesUseCase
import com.diid.stayflow.authorization.application.service.mapper.result

class ListAdminTemplatesService(
    private val flow: AdminAccessWorkflow,
) : ListAdminTemplatesUseCase {
    override fun execute() =
        flow.work.execute {
            flow.require("admin.template.read")
            flow.repository.templates().map { it.result() }
        }
}
