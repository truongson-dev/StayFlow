package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.command.ResetPasswordCommand
import com.diid.stayflow.authentication.application.result.PasswordResetResult

/**
 * Consumes the OTP, changes the password and revokes sessions atomically without issuing a new session.
 */
interface ResetPasswordUseCase {
    fun execute(command: ResetPasswordCommand): PasswordResetResult
}
