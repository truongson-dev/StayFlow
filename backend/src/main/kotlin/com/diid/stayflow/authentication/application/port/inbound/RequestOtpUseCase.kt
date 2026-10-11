package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.command.RequestOtpCommand
import com.diid.stayflow.authentication.application.result.ChallengeResult

/**
 * Requires valid Staff, Owner, Agency or Admin credentials before issuing a sign-in email OTP.
 */
interface RequestOtpUseCase {
    fun execute(command: RequestOtpCommand): ChallengeResult
}
