package com.diid.stayflow.analytic.application.port.inbound

import com.diid.stayflow.analytic.application.result.ProcessWorkforceResult

fun interface ReadProcessWorkforceUseCase {
    fun read(
        accommodationId: String,
        processId: String,
        page: Int,
        size: Int,
        onDuty: Boolean?,
    ): ProcessWorkforceResult
}
