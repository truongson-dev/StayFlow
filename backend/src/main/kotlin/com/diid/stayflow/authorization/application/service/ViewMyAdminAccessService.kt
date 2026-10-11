package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.ViewMyAdminAccessUseCase
import com.diid.stayflow.authorization.application.service.mapper.result

class ViewMyAdminAccessService(
    private val flow: AdminAccessWorkflow,
) : ViewMyAdminAccessUseCase {
    override fun execute() = flow.work.execute { flow.result(flow.actor()) }
}
