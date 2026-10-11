package com.diid.stayflow.analytic.adapter.inbound.web.mapper

import com.diid.stayflow.analytic.adapter.inbound.web.response.AbandonedGuestCheckoutAttemptResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.OpenedProcessCaseResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.RecordedProcessStepResponse
import com.diid.stayflow.analytic.application.result.AbandonedGuestCheckoutAttemptResult
import com.diid.stayflow.analytic.application.result.OpenedProcessCaseResult
import com.diid.stayflow.analytic.application.result.RecordedProcessStepResult

internal fun OpenedProcessCaseResult.response() = OpenedProcessCaseResponse(processId, version, caseId, openedAt, created)

internal fun RecordedProcessStepResult.response() = RecordedProcessStepResponse(processId, caseId, clientSeq, applied)

internal fun AbandonedGuestCheckoutAttemptResult.response() = AbandonedGuestCheckoutAttemptResponse(processId, caseId, abandoned)
