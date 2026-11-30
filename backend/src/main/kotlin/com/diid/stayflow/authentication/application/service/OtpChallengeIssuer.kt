package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.outbound.SecretDigester
import com.diid.stayflow.authentication.application.port.outbound.SecretGenerator
import com.diid.stayflow.authentication.application.port.outbound.VerificationEmail
import com.diid.stayflow.authentication.application.result.ChallengeResult
import com.diid.stayflow.authentication.domain.model.Account
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.model.OtpCodeType
import com.diid.stayflow.authentication.domain.model.VerificationScope
import com.diid.stayflow.authentication.domain.port.outbound.OtpChallengeRepository
import com.diid.stayflow.authentication.domain.service.OtpChallengePolicy
import com.diid.stayflow.authentication.domain.service.OtpCodeConfigurationPolicy
import java.time.Instant
import java.util.UUID

/**
 * Coordinates cooldown, replacement of old OTPs, challenge storage and email delivery.
 * The caller has locked the account and owns the transaction; this helper never commits part of the use case.
 */
class OtpChallengeIssuer(
    private val challenges: OtpChallengeRepository,
    private val generator: SecretGenerator,
    private val digester: SecretDigester,
    private val email: VerificationEmail,
    private val policy: OtpChallengePolicy,
    private val codes: OtpCodeConfigurationPolicy = OtpCodeConfigurationPolicy(),
) {
    fun issue(
        account: Account,
        purpose: ChallengePurpose,
        now: Instant,
        scope: VerificationScope,
        requestId: String? = null,
        actionMaterial: String = policy.actionMaterial(account),
    ): ChallengeResult {
        account.requireActive()
        val actionDigest = digester.digest(actionMaterial)
        scope.requirePurpose(purpose)
        val previous = challenges.latest(account.subject, purpose, scope)
        val actionMatches = previous?.actionDigest?.let { digester.matchesDigest(actionMaterial, it) } ?: false
        val reusable = previous?.reuseDuringCooldown(actionMatches, now)
        if (reusable != null) return ChallengeResult(requestId ?: reusable.id)
        challenges.invalidateScope(account.subject, purpose, scope, now)
        val id = requestId ?: UUID.randomUUID().toString()
        val configuration = codes.forEmail(account.email)
        val code =
            when (configuration.type) {
                OtpCodeType.RAND -> generator.randomCode()
                OtpCodeType.FIXED -> requireNotNull(configuration.fixedCode)
            }
        val challenge =
            policy.issue(
                id,
                account,
                purpose,
                digester.digest(policy.secretMaterial(id, code)),
                actionDigest,
                now,
                scope,
            )
        challenges.save(challenge)
        if (configuration.type == OtpCodeType.RAND) email.send(account.email, account.name, purpose, code, challenge.expiresAt)
        return ChallengeResult(id)
    }
}
