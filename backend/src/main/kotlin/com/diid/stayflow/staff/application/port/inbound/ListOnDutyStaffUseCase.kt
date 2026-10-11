package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.query.ListOnDutyStaffQuery
import com.diid.stayflow.staff.application.result.OnDutyStaffPageResult

fun interface ListOnDutyStaffUseCase {
    fun execute(input: ListOnDutyStaffQuery): OnDutyStaffPageResult
}
