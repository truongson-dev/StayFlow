package com.diid.stayflow.configuration.application.service

import com.diid.stayflow.configuration.application.command.UpdateConfigurationCommand
import com.diid.stayflow.configuration.application.port.inbound.RequestUpdateConfigurationChallengeUseCase

class RequestUpdateConfigurationChallengeService(
    private val workflow: ConfigurationWorkflow,
) : RequestUpdateConfigurationChallengeUseCase {
    override fun execute(command: UpdateConfigurationCommand) = workflow.requestChallenge(command.toAction())
}
