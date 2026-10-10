package com.diid.stayflow.configuration.application.service

import com.diid.stayflow.configuration.application.port.inbound.ReadHousekeepingConfigurationUseCase
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationUnitOfWork
import com.diid.stayflow.configuration.application.result.HousekeepingConfigurationResult
import com.diid.stayflow.configuration.application.result.HousekeepingConfigurationUnavailable
import com.diid.stayflow.configuration.domain.model.BusinessPolicyKey
import com.diid.stayflow.configuration.domain.model.HousekeepingValue
import com.diid.stayflow.configuration.domain.port.outbound.ConfigurationRepository

class ReadHousekeepingConfigurationService(
    private val work: ConfigurationUnitOfWork,
    private val repository: ConfigurationRepository,
) : ReadHousekeepingConfigurationUseCase {
    override fun execute(accommodationId: String): HousekeepingConfigurationResult =
        try {
            work.execute {
                val value = repository.snapshot(accommodationId).effective(BusinessPolicyKey.TASK_HOUSEKEEPING) as HousekeepingValue
                HousekeepingConfigurationResult(value.scheduled, value.intervalDays, value.serviceAt, value.inspectionRequired)
            }
        } catch (failure: RuntimeException) {
            throw HousekeepingConfigurationUnavailable(failure)
        }
}
