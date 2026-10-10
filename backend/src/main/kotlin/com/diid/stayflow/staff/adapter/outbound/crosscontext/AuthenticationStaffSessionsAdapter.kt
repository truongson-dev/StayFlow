package com.diid.stayflow.staff.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.command.RevokeStaffSessionsCommand
import com.diid.stayflow.authentication.application.port.inbound.RevokeStaffSessionsUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffSessions
import java.time.Instant

class AuthenticationStaffSessionsAdapter(
    private val revoke: RevokeStaffSessionsUseCase,
) : StaffSessions {
    override fun revoke(
        staffId: String,
        scope: String,
        now: Instant,
    ) = revoke.execute(RevokeStaffSessionsCommand(staffId, scope, now))
}
