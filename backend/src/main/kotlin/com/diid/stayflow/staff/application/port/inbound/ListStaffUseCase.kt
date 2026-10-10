package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.query.ListStaffQuery
import com.diid.stayflow.staff.application.result.StaffPageResult

fun interface ListStaffUseCase {
    fun execute(input: ListStaffQuery): StaffPageResult
}
