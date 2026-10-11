package com.diid.stayflow.configuration.application.result

data class ProcessMonitoringThresholdResult(
    val processId: String,
    val processVersion: Int,
    val elementId: String,
    val metricType: String,
    val thresholdSeconds: Int,
)
