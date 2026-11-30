package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.ForgotPasswordCommand
import com.diid.stayflow.authentication.application.port.inbound.ForgotPasswordUseCase
import com.diid.stayflow.authentication.application.port.outbound.EmailDeliveryUnavailable
import com.diid.stayflow.authentication.application.port.outbound.SecretDigester
import com.diid.stayflow.authentication.application.port.outbound.VerificationEmail
import com.diid.stayflow.authentication.application.result.ChallengeResult
import com.diid.stayflow.authentication.domain.exception.OtpCooldownException
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.model.VerificationScope
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.port.outbound.LoginIdentityRepository
import com.diid.stayflow.authentication.domain.service.AdminNetworkPolicy
import com.diid.stayflow.authentication.domain.service.CredentialPolicy
import com.diid.stayflow.authentication.domain.service.OtpChallengePolicy
import java.time.Clock

/**
 * Requests a reset OTP for an email without revealing whether it has an account or whether that account is active.
 * One OTP goes to the email's login identity, through its first available account in the order Owner, Staff, Agency;
 * the new password then applies to every role of the identity. Admin has its own credential and is reached only by type ADMIN,
 * and only from the admin network: elsewhere the request is answered as if no such Admin existed.
 * Request IDs use normalized email and minute; nonexistent accounts never create fake database subjects.
 */
class ForgotPasswordService(
    private val transaction: AuthenticationTransaction,
    private val accounts: AccountRepository,
    private val identities: LoginIdentityRepository,
    private val challenges: OtpChallengeIssuer,
    private val digester: SecretDigester,
    private val email: VerificationEmail,
    private val credentials: CredentialPolicy,
    private val otp: OtpChallengePolicy,
    private val clock: Clock,
    private val adminNetwork: AdminNetworkPolicy,
) : ForgotPasswordUseCase {
    override fun execute(command: ForgotPasswordCommand): ChallengeResult {
        val admin = command.type == ADMIN
        if (admin) credentials.accountType(ADMIN, command.accommodationId)
        val normalizedEmail = credentials.normalizeEmail(command.email)
        email.checkAvailable()
        var requestId: String? = null
        return try {
            transaction.execute {
                val adminReachable = adminNetwork.permits(SubjectType.ADMIN, command.viaAdminNetwork)
                val candidate =
                    if (admin) {
                        accounts.findAdminByEmail(normalizedEmail)?.subject?.takeIf { adminReachable }
                    } else {
                        firstAvailable(normalizedEmail)
                    }
                val account =
                    candidate
                        ?.let { accounts.find(it, lock = true) }
                        ?.takeIf { credentials.normalizeEmail(it.email) == normalizedEmail }
                // Read the time after acquiring the lock so a waiting request cannot use an older minute ID after a newer request.
                val now = clock.instant()
                val namespace = if (admin) OtpChallengePolicy.ADMIN_NAMESPACE else OtpChallengePolicy.IDENTITY_NAMESPACE
                val id = digester.digest(otp.resetRequestMaterial("", normalizedEmail, now, namespace))
                requestId = id
                if (account == null || !account.isAvailable()) {
                    ChallengeResult(id)
                } else {
                    challenges.issue(account, ChallengePurpose.PASSWORD_RESET, now, VerificationScope.Account, id)
                }
            }
        } catch (_: OtpCooldownException) {
            // A cooldown response here would reveal account state; this ID makes no promise that a code is usable.
            ChallengeResult(requireNotNull(requestId))
        } catch (_: EmailDeliveryUnavailable) {
            // A synchronous adapter failure rolls back; the response still does not reveal whether the account exists.
            ChallengeResult(requireNotNull(requestId))
        }
    }

    /** The representative account of the email's identity; the sort order of subjects is fixed, so it is deterministic. */
    private fun firstAvailable(normalizedEmail: String): Subject? =
        identities
            .findByEmail(normalizedEmail)
            ?.let { identities.subjects(it.id) }
            ?.firstOrNull { accounts.find(it)?.isAvailable() == true }

    private companion object {
        const val ADMIN = "ADMIN"
    }
}
