package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.port.inbound.ListOnDutyStaffUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffRoleDirectory
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.application.query.ListOnDutyStaffQuery
import com.diid.stayflow.staff.application.result.OnDutyStaffPageResult
import com.diid.stayflow.staff.application.result.OnDutyStaffResult
import com.diid.stayflow.staff.domain.exception.invalid
import com.diid.stayflow.staff.domain.port.outbound.OnDutyStaffRepository
import com.diid.stayflow.staff.domain.service.EmployeeRosterPolicy
import java.time.Clock

class ListOnDutyStaffService(
    private val work: StaffUnitOfWork,
    private val access: StaffAccess,
    private val staff: OnDutyStaffRepository,
    private val roles: StaffRoleDirectory,
    private val clock: Clock,
    private val policy: EmployeeRosterPolicy,
) : ListOnDutyStaffUseCase {
    override fun execute(input: ListOnDutyStaffQuery) =
        work.execute {
            if (input.page < 0 || input.size !in 1..100 || input.page.toLong() * input.size > Int.MAX_VALUE) invalid("Invalid pagination")
            policy.requireRole(input.roleCode)
            access.require(access.actor(), input.accommodationId, "staff.account.read")
            val people = staff.find(input.accommodationId, clock.instant()).map { it.profile }
            val snapshots = if (people.isEmpty()) emptyMap() else roles.read(input.accommodationId, people.map { it.id }.toSet())
            // Authorization owns grants. Filter its projection before pagination, never per page.
            val rows =
                people
                    .asSequence()
                    .mapNotNull { person ->
                        val employeeRoles = policy.roles(snapshots[person.id].orEmpty())
                        if (employeeRoles.isEmpty() || (input.roleCode != null && input.roleCode !in employeeRoles)) {
                            null
                        } else {
                            OnDutyStaffResult(person.id, person.name, employeeRoles)
                        }
                    }.drop(input.page * input.size)
                    .take(input.size + 1)
                    .toList()
            OnDutyStaffPageResult(rows.take(input.size), input.page, input.size, rows.size > input.size)
        }
}
