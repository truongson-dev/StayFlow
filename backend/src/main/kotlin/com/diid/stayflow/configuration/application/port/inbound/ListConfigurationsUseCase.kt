package com.diid.stayflow.configuration.application.port.inbound

import com.diid.stayflow.configuration.application.query.ConfigurationQuery
import com.diid.stayflow.configuration.application.result.ConfigurationEntryResult

fun interface ListConfigurationsUseCase {
    fun execute(query: ConfigurationQuery): List<ConfigurationEntryResult>
}
