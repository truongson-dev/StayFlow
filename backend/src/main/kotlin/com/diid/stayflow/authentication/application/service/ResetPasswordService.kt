package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.ResetPasswordCommand
import com.diid.stayflow.authentication.application.port.inbound.ResetPasswordUseCase
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.authentication.application.result.PasswordResetResult
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.service.CredentialPolicy
import java.time.Clock

/**
 * Consumes the OTP, changes the identity password, invalidates other challenges and revokes sessions of every role
 * on that identity in one transaction.
 * Does not call VerifyOtpUseCase, which issues tokens and owns a separate transaction.
 */
class ResetPasswordService(
    private val transaction: AuthenticationTransaction,
    private val verifier: OtpChallengeVerifier,
    private val rotation: CredentialRotation,
    private val passwords: PasswordHasher,
    private val policy: CredentialPolicy,
    private val clock: Clock,
) : ResetPasswordUseCase {
    override fun execute(command: ResetPasswordCommand): PasswordResetResult {
        policy.requireNewPassword(command.password)
        return transaction.execute {
            val account =
                verifier.consume(
                    command.challengeId,
                    command.code,
                    ChallengePurpose.PASSWORD_RESET,
                    command.viaAdminNetwork,
                    clock::instant,
                )
            val now = clock.instant()
            rotation.change(account, passwords.passwordHash(command.password), now)
            PasswordResetResult
        }
    }
}
