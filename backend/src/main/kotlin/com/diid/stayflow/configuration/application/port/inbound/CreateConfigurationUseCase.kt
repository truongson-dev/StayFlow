package com.diid.stayflow.configuration.application.port.inbound

import com.diid.stayflow.configuration.application.command.VerifiedCreateConfigurationCommand
import com.diid.stayflow.configuration.application.result.ConfigurationEntryResult

fun interface CreateConfigurationUseCase {
    fun execute(command: VerifiedCreateConfigurationCommand): ConfigurationEntryResult
}
