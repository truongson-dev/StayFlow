package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.query.ListStaffActivitiesQuery
import com.diid.stayflow.staff.application.result.StaffActivityPageResult

fun interface ListStaffActivitiesUseCase {
    fun execute(input: ListStaffActivitiesQuery): StaffActivityPageResult
}
