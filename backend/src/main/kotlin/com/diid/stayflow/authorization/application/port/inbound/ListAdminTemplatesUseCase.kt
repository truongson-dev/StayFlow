package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.result.AdminTemplateResult

interface ListAdminTemplatesUseCase {
    fun execute(): List<AdminTemplateResult>
}
