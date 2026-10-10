package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.query.ListStaffRosterQuery
import com.diid.stayflow.staff.application.result.StaffRosterPageResult

fun interface ListStaffRosterUseCase {
    fun execute(input: ListStaffRosterQuery): StaffRosterPageResult
}
