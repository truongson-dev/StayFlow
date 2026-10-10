package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.query.ViewStaffAccessQuery
import com.diid.stayflow.authorization.application.result.StaffAccessResult

fun interface ViewStaffAccessUseCase {
    fun execute(query: ViewStaffAccessQuery): StaffAccessResult
}
