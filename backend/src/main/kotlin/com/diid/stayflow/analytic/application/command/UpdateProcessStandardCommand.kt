package com.diid.stayflow.analytic.application.command

/** AUTO follows DiFlow's recent average; MANUAL pins the hotel's own value for the step. */
enum class ProcessStandardMode { AUTO, MANUAL }

data class UpdateProcessStandardCommand(
    val accommodationId: String,
    val processId: String,
    val processVersion: Int,
    val elementId: String,
    val metricType: String,
    val mode: ProcessStandardMode,
    val manualSeconds: Int?,
)
