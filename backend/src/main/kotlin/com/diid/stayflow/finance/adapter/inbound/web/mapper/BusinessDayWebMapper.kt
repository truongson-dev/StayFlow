package com.diid.stayflow.finance.adapter.inbound.web.mapper

import com.diid.stayflow.finance.adapter.inbound.web.response.BusinessDayChecklistResponse
import com.diid.stayflow.finance.adapter.inbound.web.response.BusinessDayHistoryResponse
import com.diid.stayflow.finance.adapter.inbound.web.response.BusinessDayIssueResponse
import com.diid.stayflow.finance.adapter.inbound.web.response.BusinessDayResponse
import com.diid.stayflow.finance.application.result.BusinessDayChecklistResult
import com.diid.stayflow.finance.application.result.BusinessDayHistoryResult
import com.diid.stayflow.finance.application.result.BusinessDayResult

internal fun BusinessDayResult.response() =
    BusinessDayResponse(id, accommodationId, businessDate, openedAt, closedAt, closedByActorType, closedByActorId, note)

internal fun BusinessDayHistoryResult.response() = BusinessDayHistoryResponse(items.map { it.response() }, nextBefore)

internal fun BusinessDayChecklistResult.response() =
    BusinessDayChecklistResponse(
        businessDate,
        latestClosableDate,
        closableFrom,
        issues.map { BusinessDayIssueResponse(it.kind, it.referenceId, it.label) },
        native,
    )
