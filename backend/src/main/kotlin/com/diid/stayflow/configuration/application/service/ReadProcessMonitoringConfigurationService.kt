package com.diid.stayflow.configuration.application.service

import com.diid.stayflow.configuration.application.port.inbound.ReadProcessMonitoringConfigurationUseCase
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationUnitOfWork
import com.diid.stayflow.configuration.application.result.ProcessMonitoringThresholdResult
import com.diid.stayflow.configuration.domain.model.BusinessPolicyKey
import com.diid.stayflow.configuration.domain.model.ProcessMonitoringValue
import com.diid.stayflow.configuration.domain.port.outbound.ConfigurationRepository

class ReadProcessMonitoringConfigurationService(
    private val work: ConfigurationUnitOfWork,
    private val repository: ConfigurationRepository,
) : ReadProcessMonitoringConfigurationUseCase {
    override fun execute(accommodationId: String): List<ProcessMonitoringThresholdResult> =
        work.execute {
            val value = repository.snapshot(accommodationId).effective(BusinessPolicyKey.PROCESS_MONITORING) as ProcessMonitoringValue
            value.entries.map {
                ProcessMonitoringThresholdResult(
                    it.processId,
                    it.processVersion,
                    it.elementId,
                    it.metricType,
                    it.thresholdSeconds,
                )
            }
        }
}
