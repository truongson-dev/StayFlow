package com.diid.stayflow.analytic.adapter.outbound.crosscontext

import com.diid.stayflow.analytic.application.port.outbound.AnalyticProcessThresholds
import com.diid.stayflow.configuration.application.port.inbound.ReadProcessMonitoringConfigurationUseCase
import com.diid.stayflow.configuration.application.port.inbound.ReadTaskSlaConfigurationUseCase

class ConfigurationAnalyticThresholdAdapter(
    private val policies: ReadProcessMonitoringConfigurationUseCase,
    private val sla: ReadTaskSlaConfigurationUseCase,
) : AnalyticProcessThresholds {
    override fun read(
        accommodationId: String,
        processId: String,
        processVersion: Int,
    ): Map<String, Long> =
        policies
            .execute(accommodationId)
            .filter { it.processId == processId && it.processVersion == processVersion && it.metricType == "PROCESSING" }
            .associate { it.elementId to it.thresholdSeconds * 1000L }

    override fun taskProcessingDefault(accommodationId: String): Long = sla.execute(accommodationId).processingReminderMinutes * 60_000L
}
