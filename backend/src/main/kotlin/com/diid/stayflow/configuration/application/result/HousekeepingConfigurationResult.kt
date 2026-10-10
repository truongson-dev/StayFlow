package com.diid.stayflow.configuration.application.result

import java.time.LocalTime

data class HousekeepingConfigurationResult(
    val scheduled: Boolean,
    val intervalDays: Int,
    val serviceAt: LocalTime,
    val inspectionRequired: Boolean,
)

class HousekeepingConfigurationUnavailable(
    cause: Throwable,
) : RuntimeException("Housekeeping configuration is unavailable", cause)
