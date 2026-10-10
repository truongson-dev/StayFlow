package com.diid.stayflow.configuration.application.service

import com.diid.stayflow.configuration.application.port.inbound.ListConfigurationsUseCase
import com.diid.stayflow.configuration.application.query.ConfigurationQuery

class ListConfigurationsService(
    private val workflow: ConfigurationWorkflow,
) : ListConfigurationsUseCase {
    override fun execute(query: ConfigurationQuery) = workflow.list(query)
}
