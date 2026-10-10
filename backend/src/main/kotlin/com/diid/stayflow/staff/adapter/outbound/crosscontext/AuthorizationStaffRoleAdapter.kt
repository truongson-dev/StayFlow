package com.diid.stayflow.staff.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.inbound.ReadStaffAccessBatchUseCase
import com.diid.stayflow.authorization.application.result.StaffAccessContextException
import com.diid.stayflow.staff.application.port.outbound.StaffRoleDirectory
import com.diid.stayflow.staff.domain.exception.StaffFailure
import com.diid.stayflow.staff.domain.exception.StaffFailureKind

class AuthorizationStaffRoleAdapter(
    private val snapshots: ReadStaffAccessBatchUseCase,
) : StaffRoleDirectory {
    override fun read(
        accommodationId: String,
        staffIds: Set<String>,
    ) = try {
        snapshots.execute(accommodationId, staffIds).associate { it.staffId to it.roleCodes }
    } catch (failure: StaffAccessContextException) {
        throw StaffFailure("STAFF_ROLES_UNAVAILABLE", StaffFailureKind.UNAVAILABLE, "Staff roles could not be read")
    }
}
