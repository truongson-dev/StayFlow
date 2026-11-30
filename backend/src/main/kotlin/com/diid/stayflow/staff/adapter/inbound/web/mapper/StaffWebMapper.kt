package com.diid.stayflow.staff.adapter.inbound.web.mapper

import com.diid.stayflow.staff.adapter.inbound.web.request.CreateStaffRequest
import com.diid.stayflow.staff.adapter.inbound.web.response.CustomShiftDurationResponse
import com.diid.stayflow.staff.adapter.inbound.web.response.MyWorkShiftResponse
import com.diid.stayflow.staff.adapter.inbound.web.response.OnDutyStaffPageResponse
import com.diid.stayflow.staff.adapter.inbound.web.response.OnDutyStaffResponse
import com.diid.stayflow.staff.adapter.inbound.web.response.StaffActivityPageResponse
import com.diid.stayflow.staff.adapter.inbound.web.response.StaffActivityResponse
import com.diid.stayflow.staff.adapter.inbound.web.response.StaffPageResponse
import com.diid.stayflow.staff.adapter.inbound.web.response.StaffResponse
import com.diid.stayflow.staff.adapter.inbound.web.response.StaffRosterPageResponse
import com.diid.stayflow.staff.adapter.inbound.web.response.StaffRosterResponse
import com.diid.stayflow.staff.adapter.inbound.web.response.WorkShiftResponse
import com.diid.stayflow.staff.application.command.CreateStaffCommand
import com.diid.stayflow.staff.application.result.MyWorkShiftResult
import com.diid.stayflow.staff.application.result.OnDutyStaffPageResult
import com.diid.stayflow.staff.application.result.StaffActivityPageResult
import com.diid.stayflow.staff.application.result.StaffPageResult
import com.diid.stayflow.staff.application.result.StaffProfileResult
import com.diid.stayflow.staff.application.result.StaffRosterPageResult
import com.diid.stayflow.staff.application.result.WorkShiftContextResult
import org.springframework.stereotype.Component

@Component
class StaffWebMapper {
    fun command(
        scope: String,
        input: CreateStaffRequest,
    ) = CreateStaffCommand(scope, input.email, input.name, input.phone, input.password, input.roleCode, input.challengeId, input.code)

    fun profile(r: StaffProfileResult) =
        StaffResponse(r.id, r.accommodationId, r.email, r.name, r.phone, r.active, r.createdAt, r.updatedAt, r.usesExistingLogin)

    fun page(r: StaffPageResult) = StaffPageResponse(r.items.map(::profile), r.page, r.size, r.hasNext)

    fun roster(r: StaffRosterPageResult) =
        StaffRosterPageResponse(
            r.items.map {
                StaffRosterResponse(it.id, it.name, it.roleCodes, it.onDuty)
            },
            r.page,
            r.size,
            r.hasNext,
        )

    fun onDuty(r: OnDutyStaffPageResult) =
        OnDutyStaffPageResponse(
            r.items.map {
                OnDutyStaffResponse(it.id, it.name, it.roleCodes)
            },
            r.page,
            r.size,
            r.hasNext,
        )

    fun activities(r: StaffActivityPageResult) =
        StaffActivityPageResponse(
            r.items.map {
                StaffActivityResponse(
                    it.id,
                    it.accommodationId,
                    it.staffId,
                    it.workShiftId,
                    it.action,
                    it.targetType,
                    it.targetId,
                    it.details,
                    it.occurredAt,
                )
            },
            r.nextCursor,
        )

    fun shift(r: WorkShiftContextResult) = WorkShiftResponse(r.id, r.staffId, r.accommodationId, r.startedAt, r.expectedEndAt, r.endedAt)

    fun myShift(r: MyWorkShiftResult) =
        MyWorkShiftResponse(
            r.shift?.let(::shift),
            r.serverTime,
            r.durationOptions,
            r.customDuration?.let { CustomShiftDurationResponse(it.minMinutes, it.maxMinutes, it.stepMinutes) },
        )
}
