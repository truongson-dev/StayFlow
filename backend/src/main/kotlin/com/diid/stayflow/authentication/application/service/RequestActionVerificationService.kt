package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.RequestActionVerificationCommand
import com.diid.stayflow.authentication.application.port.inbound.RequestActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.outbound.EmailDeliveryUnavailable
import com.diid.stayflow.authentication.application.port.outbound.VerificationEmail
import com.diid.stayflow.authentication.application.result.ActionVerificationException
import com.diid.stayflow.authentication.application.result.ChallengeResult
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.exception.OtpCooldownException
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.model.VerificationScope
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.service.OtpChallengePolicy
import java.time.Clock

class RequestActionVerificationService(
    private val transaction: AuthenticationTransaction,
    private val accounts: AccountRepository,
    private val issuer: OtpChallengeIssuer,
    private val email: VerificationEmail,
    private val policy: OtpChallengePolicy,
    private val clock: Clock,
) : RequestActionVerificationUseCase {
    override fun execute(command: RequestActionVerificationCommand): ChallengeResult {
        try {
            email.checkAvailable()
            return transaction.execute {
                val subject = actionActor(command.actorType, command.actorId, command.actorAccommodationId)
                val account = accounts.find(subject, lock = true)?.requireActive() ?: throw IdentityAuthenticationException()
                issuer.issue(
                    account,
                    ChallengePurpose.ACTION_VERIFICATION,
                    clock.instant(),
                    scope = VerificationScope.action(command.scope.operation, command.scope.targetId),
                    actionMaterial = policy.verificationActionMaterial(account, command.actionMaterial),
                )
            }
        } catch (failure: OtpCooldownException) {
            throw ActionVerificationException(failure.code, failure.retryAfterSeconds)
        } catch (_: EmailDeliveryUnavailable) {
            throw ActionVerificationException("AUTHENTICATION_UNAVAILABLE")
        } catch (failure: IdentityAuthenticationException) {
            throw ActionVerificationException(failure.code)
        } catch (_: IllegalArgumentException) {
            throw ActionVerificationException("INVALID_INPUT")
        }
    }
}

internal fun actionActor(
    type: String,
    id: String,
    accommodationId: String?,
): Subject =
    try {
        Subject(SubjectType.valueOf(type), id, accommodationId).also {
            if (it.type == SubjectType.GUEST) throw IdentityAuthenticationException("INVALID_INPUT")
        }
    } catch (_: IllegalArgumentException) {
        throw IdentityAuthenticationException("INVALID_INPUT")
    }
