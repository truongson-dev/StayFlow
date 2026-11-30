package com.diid.stayflow.configuration.adapter.outbound.crosscontext

import com.diid.stayflow.configuration.application.port.outbound.ConfigurationHousekeeping
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailure
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailureKind
import com.diid.stayflow.task.application.port.inbound.HasHousekeepingInspectorUseCase
import com.diid.stayflow.task.application.result.TaskOperationException

class TaskHousekeepingAdapter(
    private val inspectors: HasHousekeepingInspectorUseCase,
) : ConfigurationHousekeeping {
    override fun hasInspector(accommodationId: String): Boolean =
        try {
            inspectors.execute(accommodationId)
        } catch (failure: TaskOperationException) {
            throw ConfigurationFailure(
                "CONFIGURATION_UNAVAILABLE",
                ConfigurationFailureKind.UNAVAILABLE,
                "Could not verify inspection staffing",
            )
        }
}
