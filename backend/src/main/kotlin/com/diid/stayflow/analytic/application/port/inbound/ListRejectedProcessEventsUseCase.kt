package com.diid.stayflow.analytic.application.port.inbound

import com.diid.stayflow.analytic.application.query.ListRejectedProcessEventsQuery
import com.diid.stayflow.analytic.application.result.RejectedProcessEventResult

fun interface ListRejectedProcessEventsUseCase {
    fun execute(query: ListRejectedProcessEventsQuery): List<RejectedProcessEventResult>
}
