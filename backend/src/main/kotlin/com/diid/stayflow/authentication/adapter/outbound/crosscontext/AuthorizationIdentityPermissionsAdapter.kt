package com.diid.stayflow.authentication.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.outbound.IdentityPermissionSnapshot
import com.diid.stayflow.authentication.application.port.outbound.IdentityPermissions
import com.diid.stayflow.authorization.application.port.inbound.ReadStaffAccessUseCase
import com.diid.stayflow.authorization.application.query.ReadStaffAccessQuery

class AuthorizationIdentityPermissionsAdapter(
    private val access: ReadStaffAccessUseCase,
) : IdentityPermissions {
    override fun read(
        staffId: String,
        accommodationId: String,
    ): IdentityPermissionSnapshot {
        val snapshot = access.execute(ReadStaffAccessQuery(staffId, accommodationId))
        return IdentityPermissionSnapshot(snapshot?.roleCodes?.toSet().orEmpty(), snapshot?.permissionCodes?.toSet().orEmpty())
    }
}
