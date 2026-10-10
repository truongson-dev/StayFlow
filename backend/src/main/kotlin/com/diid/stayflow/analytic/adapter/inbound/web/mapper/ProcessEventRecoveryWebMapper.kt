package com.diid.stayflow.analytic.adapter.inbound.web.mapper

import com.diid.stayflow.analytic.adapter.inbound.web.response.RejectedProcessEventResponse
import com.diid.stayflow.analytic.application.result.RejectedProcessEventResult

internal fun RejectedProcessEventResult.response() =
    RejectedProcessEventResponse(eventId, processId, processVersion, caseId, elementId, failedAt, failureReason, attemptCount)
