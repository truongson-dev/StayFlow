package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.command.VerifyOtpCommand
import com.diid.stayflow.authentication.application.result.SignInResult

/**
 * Verifies a single-use OTP and issues tokens within the same transaction.
 */
interface VerifyOtpUseCase {
    fun execute(command: VerifyOtpCommand): SignInResult
}
