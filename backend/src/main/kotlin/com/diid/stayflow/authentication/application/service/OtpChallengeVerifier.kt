package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.outbound.SecretDigester
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.Account
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.port.outbound.OtpChallengeRepository
import com.diid.stayflow.authentication.domain.service.AdminNetworkPolicy
import com.diid.stayflow.authentication.domain.service.OtpChallengePolicy
import java.time.Instant

/**
 * Shared verification for OTP sign-in and password reset; it never calls another public use case.
 * Attempt and consumption changes share the transaction with the action authorized by the OTP.
 * An Admin challenge is consumed only from the admin network ([viaAdminNetwork]); elsewhere it fails like a wrong code,
 * before any attempt is counted.
 */
class OtpChallengeVerifier(
    private val accounts: AccountRepository,
    private val challenges: OtpChallengeRepository,
    private val digester: SecretDigester,
    private val policy: OtpChallengePolicy,
    private val adminNetwork: AdminNetworkPolicy,
) {
    fun consume(
        id: String,
        code: String,
        purpose: ChallengePurpose,
        viaAdminNetwork: Boolean,
        now: () -> Instant,
    ): Account {
        val material = policy.secretMaterial(id, code)
        val candidate = challenges.find(id) ?: throw IdentityAuthenticationException()
        // Always lock the account before the OTP/session to serialize consumption, reset and refresh consistently.
        val account = accounts.find(candidate.subject, lock = true)?.requireActive() ?: throw IdentityAuthenticationException()
        adminNetwork.require(account.subject.type, viaAdminNetwork)
        val challenge = challenges.find(id, lock = true) ?: throw IdentityAuthenticationException()
        val secretMatches = digester.matchesDigest(material, challenge.secretHash)
        val actionMatches = challenge.actionDigest?.let { digester.matchesDigest(policy.actionMaterial(account), it) } ?: false
        val attempt = challenge.attempt(purpose, secretMatches, actionMatches, now())
        if (attempt.challenge != challenge) challenges.save(attempt.challenge)
        if (!attempt.accepted) throw IdentityAuthenticationException()
        return account
    }
}
