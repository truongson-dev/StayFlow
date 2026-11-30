package com.diid.stayflow.analytic.adapter.inbound.web.mapper

import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessLoadHourResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessLoadResponse
import com.diid.stayflow.analytic.application.result.ProcessLoadResult

internal fun ProcessLoadResult.response() =
    ProcessLoadResponse(
        processId,
        days,
        totalCases,
        hours.map { ProcessLoadHourResponse(it.hour, it.good, it.watch, it.warn, it.bad, it.none) },
    )
