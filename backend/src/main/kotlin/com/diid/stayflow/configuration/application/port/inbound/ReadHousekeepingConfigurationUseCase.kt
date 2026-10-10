package com.diid.stayflow.configuration.application.port.inbound

import com.diid.stayflow.configuration.application.result.HousekeepingConfigurationResult

/** Internal effective policy read; operator edits still use Configuration's authorization and verification flow. */
fun interface ReadHousekeepingConfigurationUseCase {
    fun execute(accommodationId: String): HousekeepingConfigurationResult
}
