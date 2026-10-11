package com.diid.stayflow.configuration.application.service

import com.diid.stayflow.configuration.application.command.VerifiedCreateConfigurationCommand
import com.diid.stayflow.configuration.application.port.inbound.CreateConfigurationUseCase

class CreateConfigurationService(
    private val workflow: ConfigurationWorkflow,
) : CreateConfigurationUseCase {
    override fun execute(command: VerifiedCreateConfigurationCommand) =
        workflow.mutate(VerifiedConfigurationCommand(command.action.toAction(), command.challengeId, command.code))
}
