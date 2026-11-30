package com.diid.stayflow.configuration.application.service

import com.diid.stayflow.configuration.application.port.inbound.ReadConfigurationCatalogUseCase
import com.diid.stayflow.configuration.application.query.ConfigurationQuery

class ReadConfigurationCatalogService(
    private val workflow: ConfigurationWorkflow,
) : ReadConfigurationCatalogUseCase {
    override fun execute(query: ConfigurationQuery) = workflow.catalog(query)
}
