package com.diid.stayflow.configuration.application.service

import com.diid.stayflow.configuration.application.port.inbound.ReadConfigurationUseCase
import com.diid.stayflow.configuration.application.query.ConfigurationQuery

class ReadConfigurationService(
    private val workflow: ConfigurationWorkflow,
) : ReadConfigurationUseCase {
    override fun execute(query: ConfigurationQuery) = workflow.read(query)
}
