package com.diid.stayflow.task.adapter.outbound.crosscontext

import com.diid.stayflow.configuration.application.port.inbound.ReadHousekeepingConfigurationUseCase
import com.diid.stayflow.task.application.port.outbound.TaskHousekeepingConfiguration
import com.diid.stayflow.task.application.port.outbound.TaskHousekeepingPolicy
import com.diid.stayflow.task.domain.service.HousekeepingSchedule

class ConfigurationTaskHousekeepingAdapter(
    private val configuration: ReadHousekeepingConfigurationUseCase,
) : TaskHousekeepingConfiguration {
    override fun read(accommodationId: String) =
        taskContext {
            configuration.execute(accommodationId).let {
                TaskHousekeepingPolicy(HousekeepingSchedule(it.scheduled, it.intervalDays, it.serviceAt), it.inspectionRequired)
            }
        }
}
