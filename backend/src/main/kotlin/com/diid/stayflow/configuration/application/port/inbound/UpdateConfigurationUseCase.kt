package com.diid.stayflow.configuration.application.port.inbound

import com.diid.stayflow.configuration.application.command.VerifiedUpdateConfigurationCommand
import com.diid.stayflow.configuration.application.result.ConfigurationEntryResult

fun interface UpdateConfigurationUseCase {
    fun execute(command: VerifiedUpdateConfigurationCommand): ConfigurationEntryResult
}
