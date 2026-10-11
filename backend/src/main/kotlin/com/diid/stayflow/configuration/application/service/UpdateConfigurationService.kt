package com.diid.stayflow.configuration.application.service

import com.diid.stayflow.configuration.application.command.VerifiedUpdateConfigurationCommand
import com.diid.stayflow.configuration.application.port.inbound.UpdateConfigurationUseCase

class UpdateConfigurationService(
    private val workflow: ConfigurationWorkflow,
) : UpdateConfigurationUseCase {
    override fun execute(command: VerifiedUpdateConfigurationCommand) =
        workflow.mutate(VerifiedConfigurationCommand(command.action.toAction(), command.challengeId, command.code))
}
