package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.RequestOtpCommand
import com.diid.stayflow.authentication.application.port.inbound.RequestOtpUseCase
import com.diid.stayflow.authentication.application.result.ChallengeResult
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.model.VerificationScope
import java.time.Clock

/**
 * Requires a human account to prove its password before issuing an email OTP; Staff accounts supply their accommodation scope.
 * Fixes the purpose to EMAIL_VERIFICATION so callers cannot request a code for an arbitrary action.
 */
class RequestOtpService(
    private val transaction: AuthenticationTransaction,
    private val credentials: CredentialAuthenticator,
    private val challenges: OtpChallengeIssuer,
    private val clock: Clock,
) : RequestOtpUseCase {
    override fun execute(command: RequestOtpCommand): ChallengeResult =
        transaction.execute {
            val account =
                credentials.authenticate(
                    command.type,
                    command.email,
                    command.password,
                    command.accommodationId,
                    command.viaAdminNetwork,
                )
            challenges.issue(account, ChallengePurpose.EMAIL_VERIFICATION, clock.instant(), VerificationScope.Account)
        }
}
