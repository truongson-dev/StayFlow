package com.diid.stayflow.authorization.application.port.inbound
import com.diid.stayflow.authorization.application.command.SaveAdminTemplateCommand
import com.diid.stayflow.authorization.application.result.AdminTemplateResult

interface SaveAdminTemplateUseCase {
    fun execute(command: SaveAdminTemplateCommand): AdminTemplateResult
}
