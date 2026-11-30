package com.diid.stayflow.configuration.application.service

import com.diid.stayflow.configuration.application.command.CreateConfigurationCommand
import com.diid.stayflow.configuration.application.port.inbound.RequestCreateConfigurationChallengeUseCase

class RequestCreateConfigurationChallengeService(
    private val workflow: ConfigurationWorkflow,
) : RequestCreateConfigurationChallengeUseCase {
    override fun execute(command: CreateConfigurationCommand) = workflow.requestChallenge(command.toAction())
}
