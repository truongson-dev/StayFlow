package com.diid.stayflow.configuration.application.service

import com.diid.stayflow.configuration.application.command.DeleteConfigurationCommand
import com.diid.stayflow.configuration.application.port.inbound.RequestDeleteConfigurationChallengeUseCase

class RequestDeleteConfigurationChallengeService(
    private val workflow: ConfigurationWorkflow,
) : RequestDeleteConfigurationChallengeUseCase {
    override fun execute(command: DeleteConfigurationCommand) = workflow.requestChallenge(command.toAction())
}
