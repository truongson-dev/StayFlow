package com.diid.stayflow.staff.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.command.ChangeLoginEmailCommand
import com.diid.stayflow.authentication.application.command.CreateStaffCredentialCommand
import com.diid.stayflow.authentication.application.port.inbound.ChangeLoginEmailUseCase
import com.diid.stayflow.authentication.application.port.inbound.CreateStaffCredentialUseCase
import com.diid.stayflow.authentication.application.result.AccountProvisioningException
import com.diid.stayflow.authentication.application.result.StaffCredentialException
import com.diid.stayflow.staff.application.port.outbound.StaffCredentials
import com.diid.stayflow.staff.domain.exception.StaffFailure
import com.diid.stayflow.staff.domain.exception.StaffFailureKind
import java.time.Instant

class AuthenticationStaffCredentialsAdapter(
    private val create: CreateStaffCredentialUseCase,
    private val change: ChangeLoginEmailUseCase,
) : StaffCredentials {
    override fun create(
        staffId: String,
        scope: String,
        password: String,
        now: Instant,
    ): Boolean =
        try {
            create.execute(CreateStaffCredentialCommand(staffId, scope, password, now)).usesExistingLogin
        } catch (_: StaffCredentialException) {
            throw StaffFailure("STAFF_INVALID_CREDENTIAL", StaffFailureKind.INVALID_INPUT, "Invalid initial credential")
        }

    override fun changeEmail(
        staffId: String,
        scope: String,
        email: String,
    ) {
        try {
            change.execute(ChangeLoginEmailCommand("STAFF", staffId, scope, email))
        } catch (e: AccountProvisioningException) {
            if (e.code == "ACCOUNT_CONFLICT") {
                throw StaffFailure("STAFF_EMAIL_EXISTS", StaffFailureKind.CONFLICT, "A staff account already uses this email")
            }
            throw StaffFailure("STAFF_INVALID_INPUT", StaffFailureKind.INVALID_INPUT, "Invalid email")
        }
    }
}
