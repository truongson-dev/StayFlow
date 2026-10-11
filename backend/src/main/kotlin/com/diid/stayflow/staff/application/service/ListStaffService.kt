package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.port.inbound.ListStaffUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.application.query.ListStaffQuery
import com.diid.stayflow.staff.application.result.StaffPageResult
import com.diid.stayflow.staff.domain.exception.invalid
import com.diid.stayflow.staff.domain.port.outbound.StaffProfileRepository

class ListStaffService(
    private val work: StaffUnitOfWork,
    private val access: StaffAccess,
    private val profiles: StaffProfileRepository,
) : ListStaffUseCase {
    override fun execute(input: ListStaffQuery) =
        work.execute {
            if (input.page < 0 || input.size !in 1..100 || input.page.toLong() * input.size > Int.MAX_VALUE) invalid("Invalid pagination")
            access.require(access.actor(), input.accommodationId, "staff.account.read")
            val rows = profiles.list(input.accommodationId, input.name, input.email, input.active, input.page * input.size, input.size + 1)
            StaffPageResult(rows.take(input.size).map { it.profileResult() }, input.page, input.size, rows.size > input.size)
        }
}
