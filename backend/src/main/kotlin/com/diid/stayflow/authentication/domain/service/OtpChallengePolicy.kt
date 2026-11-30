package com.diid.stayflow.authentication.domain.service

import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.Account
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.model.OtpChallenge
import com.diid.stayflow.authentication.domain.model.VerificationScope
import java.time.Duration
import java.time.Instant

/**
 * Keeps OTP issuance, expiry and action binding rules together.
 * The domain prepares hash input; application ports define the contract and infrastructure supplies hashing and randomness.
 */
class OtpChallengePolicy(
    private val credentials: CredentialPolicy = CredentialPolicy(),
) {
    fun issue(
        id: String,
        account: Account,
        purpose: ChallengePurpose,
        secretHash: String,
        actionDigest: String,
        now: Instant,
        scope: VerificationScope,
    ): OtpChallenge {
        account.requireActive()
        val resendAt =
            when (purpose) {
                ChallengePurpose.EMAIL_VERIFICATION, ChallengePurpose.ACTION_VERIFICATION, ChallengePurpose.PASSWORD_RESET_LINK -> {
                    now.plus(RESEND_COOLDOWN)
                }

                ChallengePurpose.PASSWORD_RESET -> {
                    Instant.ofEpochSecond((now.epochSecond / 60 + 1) * 60)
                }
            }
        return OtpChallenge.issue(
            id,
            account.subject,
            purpose,
            secretHash,
            actionDigest,
            now,
            now.plus(if (purpose == ChallengePurpose.PASSWORD_RESET_LINK) Duration.ofMinutes(15) else LIFETIME),
            resendAt,
            scope,
        )
    }

    fun secretMaterial(
        challengeId: String,
        code: String,
    ): String {
        if (challengeId.isBlank() || code.length != CODE_LENGTH || code.any { it !in '0'..'9' }) {
            throw IdentityAuthenticationException("INVALID_INPUT")
        }
        return "$challengeId:$code"
    }

    /**
     * Bind the OTP to the current email and credential hash so changing either invalidates old codes.
     * Length prefixes prevent different field combinations from producing the same hash input.
     */
    fun actionMaterial(account: Account): String {
        val email = credentials.normalizeEmail(account.email)
        val hash = account.passwordHash
        return "email:${email.length}:$email:credential:${hash.length}:$hash"
    }

    /** The caller supplies canonical business context; bind it to the exact actor and current credential. */
    fun verificationActionMaterial(
        account: Account,
        action: String,
    ): String {
        require(action.isNotBlank()) { "Action context is required" }
        val actor = account.subject
        val fields = listOf(actor.type.name, actor.id, actor.accommodationId.orEmpty(), actionMaterial(account), action)
        return "action-verification:" + fields.joinToString(":") { "${it.length}:$it" }
    }

    /**
     * The same email, namespace and minute produce the same opaque ID, including when the account does not exist.
     * People share one namespace across their roles, so a repeated request reuses the stored challenge in its cooldown
     * without returning an unstored alias ID; Admin keeps its own.
     */
    fun resetRequestMaterial(
        accommodationId: String,
        normalizedEmail: String,
        now: Instant,
        namespace: String = IDENTITY_NAMESPACE,
    ): String {
        val scope = "${accommodationId.length}:$accommodationId:${normalizedEmail.length}:$normalizedEmail:${now.epochSecond / 60}"
        return "reset:$namespace:$scope"
    }

    companion object {
        const val IDENTITY_NAMESPACE = "IDENTITY"
        const val ADMIN_NAMESPACE = "ADMIN"
        const val CODE_LENGTH = 6
        val LIFETIME: Duration = Duration.ofMinutes(10)
        val RESEND_COOLDOWN: Duration = Duration.ofSeconds(60)
    }
}
