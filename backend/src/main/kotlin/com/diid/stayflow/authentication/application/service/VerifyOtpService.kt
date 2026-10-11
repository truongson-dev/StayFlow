package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.VerifyOtpCommand
import com.diid.stayflow.authentication.application.port.inbound.VerifyOtpUseCase
import com.diid.stayflow.authentication.application.result.SignInResult
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import java.time.Clock

/**
 * Consumes an email OTP and issues a session atomically.
 * It does not store a permanent email_verified flag because the current ERD has no such state.
 */
class VerifyOtpService(
    private val transaction: AuthenticationTransaction,
    private val challenges: OtpChallengeVerifier,
    private val sessions: SignInFlow,
    private val clock: Clock,
) : VerifyOtpUseCase {
    override fun execute(command: VerifyOtpCommand): SignInResult =
        transaction.afterVerification(
            verify = {
                challenges.consume(
                    command.challengeId,
                    command.code,
                    ChallengePurpose.EMAIL_VERIFICATION,
                    command.viaAdminNetwork,
                    clock::instant,
                )
            },
            success = { account -> sessions.begin(account, clock.instant()) },
        )
}
