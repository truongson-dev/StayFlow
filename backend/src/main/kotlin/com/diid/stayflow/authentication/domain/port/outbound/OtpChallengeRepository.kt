package com.diid.stayflow.authentication.domain.port.outbound

import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.model.OtpChallenge
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.VerificationScope
import java.time.Instant

/**
 * Stores OTP state and finds challenges for the intended account and purpose.
 * Replacing or consuming a challenge requires a transaction that locks the account first.
 */
interface OtpChallengeRepository {
    fun save(challenge: OtpChallenge)

    fun find(
        id: String,
        lock: Boolean = false,
    ): OtpChallenge?

    fun latest(
        subject: Subject,
        purpose: ChallengePurpose,
        scope: VerificationScope,
    ): OtpChallenge?

    /** Replaces only pending challenges in this exact cooldown scope. */
    fun invalidateScope(
        subject: Subject,
        purpose: ChallengePurpose,
        scope: VerificationScope,
        now: Instant,
    )

    /** Credential/account changes revoke every scope of this purpose. */
    fun invalidate(
        subject: Subject,
        purpose: ChallengePurpose,
        now: Instant,
    )
}
