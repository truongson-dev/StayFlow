package com.diid.stayflow.authentication.application.port.outbound

import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import java.time.Instant

/**
 * Delivers OTP email. The production adapter queues work after commit and avoids network calls while holding database locks.
 * Codes go only to the email channel, never into responses or logs. [name] is the account's display name, used only in the greeting.
 */
interface VerificationEmail {
    fun checkAvailable() {}

    fun send(
        email: String,
        name: String?,
        purpose: ChallengePurpose,
        code: String,
        expiresAt: Instant,
    )
}
