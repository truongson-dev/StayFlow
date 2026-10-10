package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.command.ForgotPasswordCommand
import com.diid.stayflow.authentication.application.result.ChallengeResult

/**
 * Requests a reset OTP with the same response contract for existing and nonexistent accounts.
 */
interface ForgotPasswordUseCase {
    fun execute(command: ForgotPasswordCommand): ChallengeResult
}
