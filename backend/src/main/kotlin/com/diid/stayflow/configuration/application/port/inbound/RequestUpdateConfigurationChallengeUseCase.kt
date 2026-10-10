package com.diid.stayflow.configuration.application.port.inbound

import com.diid.stayflow.configuration.application.command.UpdateConfigurationCommand
import com.diid.stayflow.configuration.application.result.ConfigurationChallengeResult

fun interface RequestUpdateConfigurationChallengeUseCase {
    fun execute(command: UpdateConfigurationCommand): ConfigurationChallengeResult
}
