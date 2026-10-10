package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.outbound.AccountSecurityMail
import com.diid.stayflow.authentication.domain.model.Account
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.port.outbound.LoginIdentityRepository
import com.diid.stayflow.authentication.domain.port.outbound.OtpChallengeRepository
import com.diid.stayflow.authentication.domain.port.outbound.RefreshSessionRepository
import java.time.Instant

/**
 * Changes a password and ends everything the old one authorized. One person has one password for all roles on the
 * email, so every account on the identity loses its sessions and pending OTPs, not only the account that changed it.
 * The caller owns the transaction and has locked the account (which locks the identity first). The account is told by mail
 * once that transaction commits: change, reset by OTP and reset by link all end here, so none can skip the notice.
 */
class CredentialRotation(
    private val accounts: AccountRepository,
    private val identities: LoginIdentityRepository,
    private val sessions: RefreshSessionRepository,
    private val challenges: OtpChallengeRepository,
    private val mail: AccountSecurityMail,
) {
    fun change(
        account: Account,
        hash: String,
        now: Instant,
    ) {
        accounts.updatePassword(account.subject, hash, now)
        affected(account.subject).forEach { subject ->
            sessions.revokeSubject(subject, now)
            ChallengePurpose.entries.forEach { challenges.invalidate(subject, it, now) }
        }
        mail.passwordChanged(account.email, account.name)
    }

    private fun affected(subject: Subject): List<Subject> =
        identities.findBySubject(subject)?.let { identities.subjects(it.id) } ?: listOf(subject)
}
