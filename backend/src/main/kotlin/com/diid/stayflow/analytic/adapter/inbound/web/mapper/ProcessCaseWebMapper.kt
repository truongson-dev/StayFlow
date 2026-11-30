package com.diid.stayflow.analytic.adapter.inbound.web.mapper

import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessCaseElementResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessCaseItemResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessCaseListResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessCaseVisitResponse
import com.diid.stayflow.analytic.application.result.ProcessCaseListResult

internal fun ProcessCaseListResult.response() =
    ProcessCaseListResponse(
        from,
        until,
        total,
        page,
        size,
        items.map { case ->
            ProcessCaseItemResponse(
                case.caseId,
                case.processId,
                case.processName,
                case.status.name,
                case.startedAt,
                case.endedAt,
                case.durationSeconds,
                case.currentStep?.let { ProcessCaseElementResponse(it.elementId, it.label) },
                case.abortReason,
                case.assigneeId,
                case.assigneeName,
                case.taskId,
                case.stepCount,
                case.steps.map {
                    ProcessCaseVisitResponse(
                        it.elementId,
                        it.label,
                        it.elementType,
                        it.startedAt,
                        it.completedAt,
                        it.assigneeId,
                        it.assigneeName,
                    )
                },
            )
        },
    )
