package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.query.ReadStaffIdentityContextQuery
import com.diid.stayflow.staff.application.result.StaffIdentityContextResult

fun interface ReadStaffIdentityContextUseCase {
    fun execute(input: ReadStaffIdentityContextQuery): StaffIdentityContextResult?
}
