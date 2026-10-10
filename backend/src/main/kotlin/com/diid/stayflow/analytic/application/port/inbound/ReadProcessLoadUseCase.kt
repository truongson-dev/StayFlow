package com.diid.stayflow.analytic.application.port.inbound

import com.diid.stayflow.analytic.application.query.ReadProcessLoadQuery
import com.diid.stayflow.analytic.application.result.ProcessLoadResult

fun interface ReadProcessLoadUseCase {
    fun read(query: ReadProcessLoadQuery): ProcessLoadResult
}
