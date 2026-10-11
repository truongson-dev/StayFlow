package com.diid.stayflow.configuration.application.port.inbound

import com.diid.stayflow.configuration.application.result.ProcessMonitoringThresholdResult

fun interface ReadProcessMonitoringConfigurationUseCase {
    fun execute(accommodationId: String): List<ProcessMonitoringThresholdResult>
}
