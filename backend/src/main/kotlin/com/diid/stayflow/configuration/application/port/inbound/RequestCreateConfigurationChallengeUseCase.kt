package com.diid.stayflow.configuration.application.port.inbound

import com.diid.stayflow.configuration.application.command.CreateConfigurationCommand
import com.diid.stayflow.configuration.application.result.ConfigurationChallengeResult

fun interface RequestCreateConfigurationChallengeUseCase {
    fun execute(command: CreateConfigurationCommand): ConfigurationChallengeResult
}
