package com.diid.stayflow.configuration.application.port.inbound

import com.diid.stayflow.configuration.application.query.ConfigurationQuery
import com.diid.stayflow.configuration.application.result.ConfigurationCatalogResult

fun interface ReadConfigurationCatalogUseCase {
    fun execute(query: ConfigurationQuery): ConfigurationCatalogResult
}
