package com.diid.stayflow.analytic.adapter.inbound.web.mapper

import com.diid.stayflow.analytic.adapter.inbound.web.response.CompletedProcessWorkResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessStaffWorkloadResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.ProcessWorkforceResponse
import com.diid.stayflow.analytic.application.result.ProcessWorkforceResult

internal fun ProcessWorkforceResult.response() =
    ProcessWorkforceResponse(
        items.map { staff ->
            ProcessStaffWorkloadResponse(
                staff.id,
                staff.name,
                staff.onDuty,
                staff.shiftStartedAt,
                staff.shiftEndsAt,
                staff.completedSince,
                staff.completedCount,
                staff.completed.map { CompletedProcessWorkResponse(it.taskId, it.caseId, it.elementId, it.completedAt) },
                staff.roleCodes,
            )
        },
        page,
        size,
        hasNext,
        observedAt,
    )
