package com.diid.stayflow.authentication.domain.service

import com.diid.stayflow.authentication.domain.model.AccessGrant
import com.diid.stayflow.authentication.domain.model.Account
import com.diid.stayflow.authentication.domain.model.RefreshSession
import java.time.Duration
import java.time.Instant

/**
 * Access lasts 15 minutes. Persistent login ends by revocation, independently of work shifts.
 */
class SessionPolicy {
    fun issue(
        account: Account,
        id: String,
        jti: String,
        familyId: String,
        tokenHash: String,
        now: Instant,
    ): RefreshSession {
        account.requireActive()
        return RefreshSession.issue(
            id,
            account.subject,
            jti,
            familyId,
            tokenHash,
            now,
        )
    }

    fun accessGrant(
        session: RefreshSession,
        now: Instant,
    ): AccessGrant {
        session.requireUsable(now)
        return AccessGrant(session.id, session.subject, now.plus(ACCESS_LIFETIME))
    }

    companion object {
        val ACCESS_LIFETIME: Duration = Duration.ofMinutes(15)
    }
}
