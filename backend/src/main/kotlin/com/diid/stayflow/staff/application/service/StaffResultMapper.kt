package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.result.StaffContextException
import com.diid.stayflow.staff.application.result.StaffIdentityContextResult
import com.diid.stayflow.staff.application.result.StaffProfileResult
import com.diid.stayflow.staff.application.result.WorkShiftContextResult
import com.diid.stayflow.staff.domain.model.StaffProfile
import com.diid.stayflow.staff.domain.model.WorkShift

internal fun StaffProfile.identityResult() = StaffIdentityContextResult(id, accommodationId, email, name, active, phone)

internal fun WorkShift.contextResult() = WorkShiftContextResult(id, staffId, accommodationId, startedAt, expectedEndAt, endedAt)

internal fun <T> context(block: () -> T): T =
    try {
        block()
    } catch (e: com.diid.stayflow.staff.domain.exception.StaffFailure) {
        throw StaffContextException(e.code, e.kind.name, e.message)
    }

internal fun StaffProfile.profileResult() = StaffProfileResult(id, accommodationId, email, name, phone, active, createdAt, updatedAt)
