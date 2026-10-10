package com.diid.stayflow.configuration.application.service

import com.diid.stayflow.configuration.application.command.VerifiedDeleteConfigurationCommand
import com.diid.stayflow.configuration.application.port.inbound.DeleteConfigurationUseCase

class DeleteConfigurationService(
    private val workflow: ConfigurationWorkflow,
) : DeleteConfigurationUseCase {
    override fun execute(command: VerifiedDeleteConfigurationCommand) =
        workflow.mutate(VerifiedConfigurationCommand(command.action.toAction(), command.challengeId, command.code))
}
