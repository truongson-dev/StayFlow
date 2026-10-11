package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.result.SignInResult
import com.diid.stayflow.authentication.domain.model.Account
import java.time.Instant

/** Authentication does not start, resume or end a Staff work shift. */
class SignInFlow(
    private val sessions: SessionIssuer,
) {
    fun begin(
        account: Account,
        now: Instant,
    ): SignInResult = SignInResult.Authenticated(sessions.issue(account, now).result)
}
