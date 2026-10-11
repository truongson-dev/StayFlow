package com.diid.stayflow.configuration.application.port.inbound

import com.diid.stayflow.configuration.application.result.TaskSlaConfigurationResult

fun interface ReadTaskSlaConfigurationUseCase {
    fun execute(accommodationId: String): TaskSlaConfigurationResult
}
