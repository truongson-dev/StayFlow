package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.port.inbound.ListStaffRosterUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffRoleDirectory
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.application.query.ListStaffRosterQuery
import com.diid.stayflow.staff.application.result.StaffRosterPageResult
import com.diid.stayflow.staff.application.result.StaffRosterResult
import com.diid.stayflow.staff.domain.exception.invalid
import com.diid.stayflow.staff.domain.port.outbound.StaffRosterRepository
import com.diid.stayflow.staff.domain.service.EmployeeRosterPolicy
import java.time.Clock

class ListStaffRosterService(
    private val work: StaffUnitOfWork,
    private val access: StaffAccess,
    private val staff: StaffRosterRepository,
    private val roles: StaffRoleDirectory,
    private val clock: Clock,
    private val policy: EmployeeRosterPolicy,
) : ListStaffRosterUseCase {
    override fun execute(input: ListStaffRosterQuery) =
        work.execute {
            if (input.page < 0 || input.size !in 1..100 || input.page.toLong() * input.size > Int.MAX_VALUE) invalid("Invalid pagination")
            policy.requireRole(input.roleCode)
            access.require(access.actor(), input.accommodationId, "staff.account.read")
            val people = staff.find(input.accommodationId, clock.instant())
            val snapshots = if (people.isEmpty()) emptyMap() else roles.read(input.accommodationId, people.map { it.id }.toSet())
            // Resolve Authorization's role projection and all filters before ordering/pagination.
            val rows =
                people
                    .asSequence()
                    .filter {
                        policy.matchesName(it.name, input.name) &&
                            (input.onDuty == null || it.onDuty == input.onDuty)
                    }.mapNotNull { person ->
                        val employeeRoles = policy.roles(snapshots[person.id].orEmpty())
                        if (employeeRoles.isEmpty() || (input.roleCode != null && input.roleCode !in employeeRoles)) {
                            null
                        } else {
                            StaffRosterResult(person.id, person.name, employeeRoles, person.onDuty)
                        }
                    }.sortedWith(compareByDescending<StaffRosterResult> { it.onDuty }.thenBy { policy.searchKey(it.name) }.thenBy { it.id })
                    .drop(input.page * input.size)
                    .take(input.size + 1)
                    .toList()
            StaffRosterPageResult(rows.take(input.size), input.page, input.size, rows.size > input.size)
        }
}
