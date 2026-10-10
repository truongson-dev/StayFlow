package com.diid.stayflow.analytic.adapter.inbound.web.mapper

import com.diid.stayflow.analytic.adapter.inbound.web.response.StaffLoadPointResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.StaffPerformanceListResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.StaffPerformanceResponse
import com.diid.stayflow.analytic.adapter.inbound.web.response.StaffWorkResponse
import com.diid.stayflow.analytic.application.result.StaffPerformanceResult

internal fun StaffPerformanceResult.response() =
    StaffPerformanceListResponse(
        from,
        until,
        bucketMinutes,
        items.map { person ->
            StaffPerformanceResponse(
                person.id,
                person.name,
                person.roleCodes,
                person.onDuty,
                person.shiftStartedAt,
                person.shiftEndsAt,
                person.openCount,
                person.completedCount,
                person.meanSeconds,
                person.currentLoadPercent,
                person.averageLoadPercent,
                person.peakLoadPercent,
                person.series.map { StaffLoadPointResponse(it.at, it.loadPercent) },
                person.openWork.map { StaffWorkResponse(it.taskId, it.caseId, it.processId, it.elementId, it.startedAt, it.endedAt) },
                person.recentWork.map { StaffWorkResponse(it.taskId, it.caseId, it.processId, it.elementId, it.startedAt, it.endedAt) },
            )
        },
    )
