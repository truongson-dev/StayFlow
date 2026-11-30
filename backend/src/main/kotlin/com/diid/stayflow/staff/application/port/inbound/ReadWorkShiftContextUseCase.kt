package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.query.ReadWorkShiftContextQuery
import com.diid.stayflow.staff.application.result.WorkShiftContextResult

fun interface ReadWorkShiftContextUseCase {
    fun execute(input: ReadWorkShiftContextQuery): WorkShiftContextResult?
}
