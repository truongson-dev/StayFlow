package com.diid.stayflow.configuration.application.port.inbound

import com.diid.stayflow.configuration.application.command.VerifiedDeleteConfigurationCommand
import com.diid.stayflow.configuration.application.result.ConfigurationEntryResult

fun interface DeleteConfigurationUseCase {
    fun execute(command: VerifiedDeleteConfigurationCommand): ConfigurationEntryResult
}
