package com.diid.stayflow.task.adapter.outbound.crosscontext

import com.diid.stayflow.configuration.application.port.inbound.ReadTaskSlaConfigurationUseCase
import com.diid.stayflow.task.application.port.outbound.TaskSlaConfiguration
import com.diid.stayflow.task.domain.service.TaskSlaPolicy

class ConfigurationTaskSlaAdapter(
    private val configuration: ReadTaskSlaConfigurationUseCase,
) : TaskSlaConfiguration {
    override fun read(accommodationId: String) =
        taskContext {
            configuration.execute(accommodationId).let {
                TaskSlaPolicy(
                    it.reminderMinutes,
                    it.escalationMinutes,
                    it.reminderEnabled,
                    it.processingReminderMinutes,
                    it.processingEscalationMinutes,
                    it.includeOffDutyManagers,
                )
            }
        }
}
