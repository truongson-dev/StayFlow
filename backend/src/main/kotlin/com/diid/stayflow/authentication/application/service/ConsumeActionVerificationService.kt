package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.ConsumeActionVerificationCommand
import com.diid.stayflow.authentication.application.port.inbound.ConsumeActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.outbound.IdentityUnitOfWork
import com.diid.stayflow.authentication.application.port.outbound.SecretDigester
import com.diid.stayflow.authentication.application.result.ActionVerificationResult
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.model.VerificationScope
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.port.outbound.OtpChallengeRepository
import com.diid.stayflow.authentication.domain.service.OtpChallengePolicy
import java.time.Clock

/** Joins the caller transaction. Rejections are data, so a bad attempt can commit without business writes. */
class ConsumeActionVerificationService(
    private val work: IdentityUnitOfWork,
    private val accounts: AccountRepository,
    private val challenges: OtpChallengeRepository,
    private val digester: SecretDigester,
    private val policy: OtpChallengePolicy,
    private val clock: Clock,
) : ConsumeActionVerificationUseCase {
    override fun execute(command: ConsumeActionVerificationCommand): ActionVerificationResult =
        work.execute verification@{
            val subject =
                runCatching { actionActor(command.actorType, command.actorId, command.actorAccommodationId) }
                    .getOrNull() ?: return@verification ActionVerificationResult(false)
            val account = accounts.find(subject, lock = true)
            if (account == null || !account.isAvailable()) return@verification ActionVerificationResult(false)
            val challenge = challenges.find(command.challengeId, lock = true) ?: return@verification ActionVerificationResult(false)
            // A different actor cannot spend another actor's attempt budget.
            if (challenge.subject != subject || challenge.purpose != ChallengePurpose.ACTION_VERIFICATION) {
                return@verification ActionVerificationResult(false)
            }
            val scope = runCatching { VerificationScope.action(command.scope.operation, command.scope.targetId) }.getOrNull()
            if (scope != challenge.scope) return@verification ActionVerificationResult(false)
            val secretMatches =
                runCatching { policy.secretMaterial(command.challengeId, command.code) }
                    .getOrNull()
                    ?.let { digester.matchesDigest(it, challenge.secretHash) } ?: false
            val actionMaterial = runCatching { policy.verificationActionMaterial(account, command.actionMaterial) }.getOrNull()
            val actionMatches =
                actionMaterial != null && challenge.actionDigest?.let {
                    digester.matchesDigest(actionMaterial, it)
                } == true
            val attempt = challenge.attempt(ChallengePurpose.ACTION_VERIFICATION, secretMatches, actionMatches, clock.instant())
            if (attempt.challenge != challenge) challenges.save(attempt.challenge)
            ActionVerificationResult(attempt.accepted)
        }
}
