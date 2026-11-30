package com.diid.stayflow.analytic.application.port.inbound

import com.diid.stayflow.analytic.application.query.ReadProcessCasesQuery
import com.diid.stayflow.analytic.application.result.ProcessCaseListResult

fun interface ReadProcessCasesUseCase {
    fun read(query: ReadProcessCasesQuery): ProcessCaseListResult
}
