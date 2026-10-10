package com.diid.stayflow.configuration.application.port.inbound

import com.diid.stayflow.configuration.application.command.DeleteConfigurationCommand
import com.diid.stayflow.configuration.application.result.ConfigurationChallengeResult

fun interface RequestDeleteConfigurationChallengeUseCase {
    fun execute(command: DeleteConfigurationCommand): ConfigurationChallengeResult
}
