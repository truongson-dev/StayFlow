package com.diid.stayflow.configuration.application.service

import com.diid.stayflow.configuration.application.port.inbound.ReadTaskSlaConfigurationUseCase
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationUnitOfWork
import com.diid.stayflow.configuration.application.result.TaskSlaConfigurationResult
import com.diid.stayflow.configuration.application.result.TaskSlaConfigurationUnavailable
import com.diid.stayflow.configuration.domain.model.BusinessPolicyKey
import com.diid.stayflow.configuration.domain.model.TaskManagerAlertMode
import com.diid.stayflow.configuration.domain.model.TaskManagerAlertsValue
import com.diid.stayflow.configuration.domain.model.TaskProcessingSlaValue
import com.diid.stayflow.configuration.domain.model.TaskSlaValue
import com.diid.stayflow.configuration.domain.port.outbound.ConfigurationRepository

class ReadTaskSlaConfigurationService(
    private val work: ConfigurationUnitOfWork,
    private val repository: ConfigurationRepository,
) : ReadTaskSlaConfigurationUseCase {
    override fun execute(accommodationId: String): TaskSlaConfigurationResult =
        try {
            work.execute {
                val snapshot = repository.snapshot(accommodationId)
                val sla = snapshot.effective(BusinessPolicyKey.TASK_SLA) as TaskSlaValue
                val processing = snapshot.effective(BusinessPolicyKey.TASK_PROCESSING_SLA) as TaskProcessingSlaValue
                val alerts = snapshot.effective(BusinessPolicyKey.TASK_MANAGER_ALERTS) as TaskManagerAlertsValue
                TaskSlaConfigurationResult(
                    sla.reminderMinutes,
                    sla.escalationMinutes,
                    snapshot.systemFlag?.enabled ?: true,
                    processing.reminderMinutes,
                    processing.escalationMinutes,
                    alerts.mode == TaskManagerAlertMode.ALL_ACTIVE_MANAGERS,
                )
            }
        } catch (failure: RuntimeException) {
            throw TaskSlaConfigurationUnavailable(failure)
        }
}
